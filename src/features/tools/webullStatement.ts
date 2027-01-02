import type { Transaction } from '@/domain/types';
import { CSV_BATCH_PREFIX } from '@/domain/otherBroker';
import { closeOn, type MarketSeries } from '@/features/dashboard/pnlModel';
import type { CsvTable } from './csvImport';

export const WEBULL_BATCH_PREFIX = `${CSV_BATCH_PREFIX}webull_`;

export interface WebullStatement {
  month: string;
  trades: WebullTrade[];
  closing: Map<string, { units: number; cost: number }>;
}

interface WebullTrade {
  date: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  units: number;
  gross: number;
  fee: number;
  net: number;
  realized: number;
  portfolio: string;
}

export type WebullProblem =
  | 'NOT_MONTHLY'
  | 'NO_SUMMARY'
  | 'UNKNOWN_SECTION'
  | 'OPTIONS'
  | 'CURRENCY'
  | 'COLUMNS'
  | 'BAD_ROW'
  | 'SAME_MONTH'
  | 'MONTH_GAP'
  | 'OPENING'
  | 'COST'
  | 'SPLIT'
  | 'CHOOSE_ALL'
  | 'UNITS';

export class WebullError extends Error {
  readonly problem: WebullProblem;
  readonly detail: string;
  constructor(problem: WebullProblem, detail = '') {
    super(`${problem} ${detail}`);
    this.problem = problem;
    this.detail = detail;
  }
}

const HEADERS = ['date', 'symbol', 'type', 'units', 'price', 'fee', 'currency', 'fx', 'note'];
const STOCK_SECTIONS = new Set(['Stocks', 'Multi Portfolio-Stocks']);
const PARTS = new Set(['TRADE RECORDS', 'PORTFOLIO SUMMARY']);
const UNIT_TOLERANCE = 1e-6;
const MONEY_TOLERANCE = 0.015;
const LOWEST_PRICE = 0.0001;
const RATE_DAYS = 10;
const LAST_TABLE = 'Portfolio Advisory';

const allRows = (t: CsvTable) => [t.headers, ...t.rows];

export const isWebullStatement = (t: CsvTable): boolean => /\bStatement\s+\d{4}-\d{2}/.test(t.headers[0] ?? '');

function strictNumber(raw: string | undefined, where: string): number {
  const s = (raw ?? '').replace(/^'/, '').replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new WebullError('BAD_ROW', where);
  return Number(s);
}

function isoDate(raw: string | undefined, where: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw ?? '');
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (!iso || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) {
    throw new WebullError('BAD_ROW', where);
  }
  return iso;
}

const nextMonth = (month: string): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

export function parseWebullStatement(table: CsvTable): WebullStatement {
  const month = /Monthly Statement\s+(\d{4}-(?:0[1-9]|1[0-2]))$/.exec(table.headers[0] ?? '')?.[1];
  if (!month) throw new WebullError('NOT_MONTHLY');
  const trades: WebullTrade[] = [];
  const closing: WebullStatement['closing'] = new Map();
  let part = '';
  let section = '';
  let columns: string[] | null = null;
  let summarySeen = false;
  let complete = false;

  for (const row of allRows(table).slice(1)) {
    if (row.length === 1) {
      const title = row[0]!;
      const currency = /^Currency:\s*(.+)$/.exec(title);
      if (currency) {
        if (currency[1] !== 'USD') throw new WebullError('CURRENCY', currency[1]);
        continue;
      }
      if (PARTS.has(title)) {
        part = title;
        section = '';
      } else section = title;
      if (part === 'PORTFOLIO SUMMARY' && section === LAST_TABLE) complete = true;
      columns = null;
      continue;
    }
    if (!STOCK_SECTIONS.has(section)) {
      throw new WebullError(/option/i.test(section) ? 'OPTIONS' : 'UNKNOWN_SECTION', section || part);
    }
    if (row.includes('Symbol & Name')) {
      columns = row;
      if (part === 'PORTFOLIO SUMMARY') summarySeen = true;
      continue;
    }
    if (!columns) throw new WebullError('COLUMNS', section);
    const names = columns;
    const get = (name: string): string => {
      const i = names.indexOf(name);
      if (i < 0) throw new WebullError('COLUMNS', name);
      return row[i] ?? '';
    };
    const symbol = get('Symbol & Name').split(/\s+/)[0]!.toUpperCase();
    const where = `${month} ${symbol}`;
    if (!symbol) throw new WebullError('BAD_ROW', where);
    const units = strictNumber(get('Quantity'), where);
    if (!(units > 0)) throw new WebullError('BAD_ROW', where);
    const portfolio = names.includes('Portfolio Name') ? get('Portfolio Name') : '';

    if (part === 'TRADE RECORDS') {
      const side = get('Buy/Sell');
      const status = names.includes('Status') ? get('Status') : '';
      if ((side !== 'BUY' && side !== 'SELL') || status) throw new WebullError('BAD_ROW', where);
      const gross = strictNumber(get('Gross Amount'), where);
      const fee = Math.abs(strictNumber(get('Comm/Fee/Tax'), where)) + Math.abs(strictNumber(get('VAT'), where));
      const net = strictNumber(get('Net Amount'), where);
      const price = strictNumber(get('Traded Price'), where);
      const expected = side === 'BUY' ? gross + fee : gross - fee;
      if (
        !(gross > 0) ||
        Math.abs(expected - net) > MONEY_TOLERANCE ||
        Math.abs(price * units - gross) > units * 0.01 + MONEY_TOLERANCE
      ) {
        throw new WebullError('BAD_ROW', where);
      }
      const realized = side === 'SELL' ? strictNumber(get('Realized P/L'), where) : 0;
      const date = isoDate(get('Trade Date'), where);
      if (!date.startsWith(month) && date !== `${nextMonth(month)}-01`) throw new WebullError('BAD_ROW', `${where} ${date}`);
      trades.push({ date, symbol, side, units, gross, fee, net, realized, portfolio });
    } else if (part === 'PORTFOLIO SUMMARY') {
      if (get('Currency') !== 'USD') throw new WebullError('CURRENCY', get('Currency'));
      if (strictNumber(get('Multi'), where) !== 1) throw new WebullError('BAD_ROW', where);
      const cost = strictNumber(get('Cost Basis'), where);
      const before = closing.get(symbol) ?? { units: 0, cost: 0 };
      closing.set(symbol, { units: before.units + units, cost: before.cost + cost });
    } else throw new WebullError('UNKNOWN_SECTION', section);
  }
  if (!summarySeen || !complete) throw new WebullError('NO_SUMMARY', month);
  return { month, trades, closing };
}

const costTolerance = (cost: number): number => 1 + Math.abs(cost) * 0.005;

export function openingOf(s: WebullStatement): Map<string, { units: number; cost: number }> {
  const opening = new Map([...s.closing].map(([k, v]) => [k, { ...v }]));
  for (const t of s.trades) {
    const p = opening.get(t.symbol) ?? { units: 0, cost: 0 };
    if (t.side === 'BUY') opening.set(t.symbol, { units: p.units - t.units, cost: p.cost - t.net });
    else opening.set(t.symbol, { units: p.units + t.units, cost: p.cost + t.net - t.realized });
  }
  for (const [symbol, p] of opening) {
    if (Math.abs(p.units) <= UNIT_TOLERANCE) opening.delete(symbol);
    else if (p.units < 0 || p.cost < -costTolerance(p.cost)) throw new WebullError('OPENING', `${s.month} ${symbol}`);
  }
  return opening;
}

const dayBefore = (month: string): string =>
  new Date(Date.parse(`${month}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

const sameUnits = (a: ReadonlyMap<string, { units: number }>, b: ReadonlyMap<string, { units: number }>): string | null =>
  [...new Set([...a.keys(), ...b.keys()])].find(
    (k) => Math.abs((a.get(k)?.units ?? 0) - (b.get(k)?.units ?? 0)) > UNIT_TOLERANCE,
  ) ?? null;

export function webullTable(
  statements: readonly WebullStatement[],
  fxOn: (date: string) => number | undefined,
): CsvTable {
  const sorted = [...statements].sort((a, b) => a.month.localeCompare(b.month));
  sorted.forEach((s, i) => {
    const before = sorted[i - 1];
    if (!before) return;
    if (before.month === s.month) throw new WebullError('SAME_MONTH', s.month);
    if (nextMonth(before.month) !== s.month) throw new WebullError('MONTH_GAP', `${before.month} → ${s.month}`);
    const opening = openingOf(s);
    const differs = sameUnits(before.closing, opening);
    if (differs) throw new WebullError('UNITS', `${s.month} ${differs}`);
    for (const [symbol, p] of before.closing) {
      if (Math.abs((opening.get(symbol)?.cost ?? 0) - p.cost) > costTolerance(p.cost)) {
        throw new WebullError('COST', `${s.month} ${symbol}`);
      }
    }
  });
  const oldest = sorted[0]!;
  const row = (date: string, symbol: string, side: string, units: number, gross: number, fee: number, note: string) => [
    date,
    symbol,
    side,
    String(units),
    String(gross / units),
    fee.toFixed(2),
    'USD',
    String(fxOn(date) ?? ''),
    note,
  ];
  return {
    headers: HEADERS,
    rows: [
      ...[...openingOf(oldest)].map(([symbol, p]) =>
        row(dayBefore(oldest.month), symbol, 'BUY', p.units, Math.max(p.cost, p.units * LOWEST_PRICE), 0, `Webull ${oldest.month} opening`),
      ),
      ...sorted.flatMap((s) =>
        s.trades.map((t) =>
          row(t.date, t.symbol, t.side, t.units, t.gross, t.fee, `Webull ${s.month}${t.portfolio ? ` (${t.portfolio})` : ''}`),
        ),
      ),
    ],
  };
}

const DOC_KEY = /^webull:([\d,-]+):/;

export const webullDocKey = (months: readonly string[], docId: string): string =>
  `webull:${[...months].sort().join(',')}:${docId}`;

export const isWebullDoc = (documentId: string): boolean => documentId.startsWith(WEBULL_BATCH_PREFIX);

export const webullMonths = (docs: readonly { id: string; docKey: string }[]): string[] =>
  [
    ...new Set(docs.filter((d) => isWebullDoc(d.id)).flatMap((d) => DOC_KEY.exec(d.docKey)?.[1]?.split(',') ?? [])),
  ].sort();

export function checkWebull(
  storedMonths: readonly string[],
  splits: readonly { symbol: string; date: string }[],
  incoming: readonly Transaction[],
  statements: readonly WebullStatement[],
): void {
  const sorted = [...statements].sort((a, b) => a.month.localeCompare(b.month));
  const missing = storedMonths.filter((m) => !sorted.some((s) => s.month === m));
  if (missing.length > 0) throw new WebullError('CHOOSE_ALL', missing.join(', '));
  for (const s of sorted) {
    const symbols = new Set([...s.closing.keys(), ...s.trades.map((t) => t.symbol)]);
    const split = splits.find((x) => x.date.startsWith(s.month) && symbols.has(x.symbol.toUpperCase()));
    if (split) throw new WebullError('SPLIT', `${split.symbol} ${split.date}`);
  }
  const net = new Map<string, { units: number }>();
  for (const t of incoming) {
    const units = (net.get(t.symbol)?.units ?? 0) + (t.type === 'BUY' ? 1 : -1) * Number(t.units);
    net.set(t.symbol, { units });
  }
  const last = sorted.at(-1)!;
  const differs = sameUnits(net, last.closing);
  if (differs) throw new WebullError('UNITS', `${last.month} ${differs}`);
}

export const storedRates = (stored: readonly Transaction[]): ReadonlyMap<string, number> =>
  new Map(
    stored
      .filter((t) => isWebullDoc(t.documentId) && Number(t.impliedFx) > 0)
      .map((t) => [t.tradeDate, Number(t.impliedFx)]),
  );

export function rateOn(
  series: MarketSeries | undefined,
  stored: ReadonlyMap<string, number>,
  date: string,
): number | undefined {
  const close = closeOn(series, date);
  const age = close ? (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${close.asOf}T00:00:00Z`)) / 86_400_000 : Infinity;
  return close && age <= RATE_DAYS ? close.price : stored.get(date);
}

export function maybeTwice(
  incoming: readonly Transaction[],
  stored: readonly Transaction[],
  coveredMonths: readonly string[],
): Transaction[] {
  const newest = [...coveredMonths].sort().at(-1);
  if (!newest) return [];
  const end = `${nextMonth(newest)}-01`;
  const typed = (t: Transaction) =>
    t.documentId.startsWith('manual_') && !isWebullDoc(t.documentId) && !t.excludedReason && t.tradeDate <= end;
  const rows = [...incoming, ...stored];
  const symbols = new Set(rows.filter((t) => isWebullDoc(t.documentId)).map((t) => t.symbol));
  const fromWebull = incoming.some((t) => isWebullDoc(t.documentId));
  return (fromWebull ? stored : incoming).filter((t) => typed(t) && symbols.has(t.symbol));
}

export function webullErrorText(e: WebullError, th: boolean): string {
  const d = e.detail ? ` (${e.detail})` : '';
  const text: Record<WebullProblem, [string, string]> = {
    NOT_MONTHLY: ['ใช้ได้เฉพาะไฟล์รายเดือน (Monthly Statement) ของ Webull', 'Only Webull monthly statements can be read'],
    NO_SUMMARY: ['ไฟล์ Webull ไม่ครบ ตารางหุ้นที่ถือหายหรือขาด', 'This Webull file is cut off: the holdings tables are missing or incomplete'],
    UNKNOWN_SECTION: ['เจอตารางที่ยังไม่รู้จักในไฟล์ Webull', 'Unknown table in the Webull file'],
    OPTIONS: ['ยังอ่านตาราง option ของ Webull ไม่ได้', 'Webull option tables cannot be read yet'],
    CURRENCY: ['อ่านได้เฉพาะรายการสกุล USD', 'Only USD rows can be read'],
    COLUMNS: ['หัวตารางในไฟล์ Webull ไม่ตรงกับที่รู้จัก', 'Unexpected columns in the Webull file'],
    BAD_ROW: ['ตัวเลขหรือวันที่ในแถวนี้ไม่ลงตัว', 'The numbers or the date of this row do not add up'],
    SAME_MONTH: ['เลือกไฟล์เดือนเดียวกันซ้ำ', 'The same month was chosen twice'],
    MONTH_GAP: ['ไฟล์ขาดเดือนตรงกลาง', 'A month is missing between the files'],
    OPENING: ['คำนวณยอดยกมาไม่ได้', 'The opening balance cannot be worked out'],
    COST: ['ต้นทุนไม่ต่อเนื่องจากเดือนก่อน', 'The cost does not follow from the month before'],
    SPLIT: ['มีหุ้นแตกพาร์ในเดือนนี้ ยังนำเข้าไม่ได้', 'A stock split in this month cannot be read yet'],
    CHOOSE_ALL: [
      'เลือกไฟล์ Webull ทุกเดือนพร้อมกัน ยังขาดเดือนที่เคยนำเข้า',
      'Choose all Webull months together; months imported before are missing',
    ],
    UNITS: ['จำนวนหุ้นไม่ตรงกับใบแจ้งยอด อาจขาดไฟล์บางเดือน', 'Share counts do not match the statement; a month may be missing'],
  };
  return `${text[e.problem][th ? 0 : 1]}${d} ${th ? 'ยังไม่ได้นำเข้าอะไร' : 'Nothing was imported'}`;
}
