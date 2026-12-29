import { describe, expect, it } from 'vitest';
import { runLedger } from '@/domain/lots';
import type { Transaction } from '@/domain/types';
import {
  buildManualTransaction,
  guessCsvMapping,
  mapCsvRowsToDrafts,
  parseCsv,
} from '@/features/tools/csvImport';
import {
  checkWebull,
  isWebullStatement,
  maybeTwice,
  openingOf,
  parseWebullStatement,
  rateOn,
  storedRates,
  WebullError,
  webullDocKey,
  webullMonths,
  webullTable,
  type WebullStatement,
} from '@/features/tools/webullStatement';

const T = 'Symbol & Name,Trade Date,Settlement Date,Buy/Sell,Quantity,Traded Price,Gross Amount,Comm/Fee/Tax,VAT,Net Amount,Realized P/L';
const TM = 'Portfolio Name,Symbol & Name,Trade Date,Time,Settlement Date,Buy/Sell,Quantity,Traded Price,Gross Amount,Net Amount,Comm/Fee/Tax,VAT,Realized P/L,Exchange,Remarks,Status';
const H = 'Symbol & Name,Quantity,Multi,Average Price,Cost Basis,Closing Price,Market Value,Unrealized P/L,Currency,Exchange';
const EMPTY = '"",,,,';

const file = (month: string, x: { trades?: string[]; multi?: string[]; held?: string[]; multiHeld?: string[]; options?: string[] }) =>
  [
    `\uFEFF"                 Monthly Statement ${month}"`,
    '"TRADE RECORDS "',
    'Stocks',
    'Currency: USD',
    T,
    ...(x.trades ?? []),
    '',
    EMPTY,
    'Options',
    ...(x.options ?? [EMPTY]),
    'Multi Portfolio-Stocks',
    'Currency: USD',
    TM,
    ...(x.multi ?? []),
    EMPTY,
    'Portfolio Advisory',
    EMPTY,
    'PORTFOLIO SUMMARY',
    'Stocks',
    H,
    ...(x.held ?? []),
    EMPTY,
    'Options',
    EMPTY,
    'Multi Portfolio-Stocks',
    `Portfolio Name,${H}`,
    ...(x.multiHeld ?? []),
    EMPTY,
    'Multi Portfolio-Options',
    EMPTY,
    'Portfolio Advisory',
    '',
  ].join('\r\n');

const SEP = file('2026-09', {
  trades: ['AAA ALPHA  INC,03/09/2026,04/09/2026,BUY,2,100.01,200.01,\'-0.20,\'-0.01,200.22,'],
  held: ['AAA ALPHA  INC,3,1,100.07,300.22,110.00,330.00,29.78,USD,NASDAQ'],
  multiHeld: ['High Risk,BBB BETA PLC,7,1,50.00,350.00,60.00,420.00,70.00,USD,NYSE'],
});
const OCT = file('2026-10', {
  trades: ['AAA ALPHA  INC,12/10/2026,13/10/2026,SELL,1,1200.00,1200.00,\'-1.20,\'-0.08,1198.72,1098.65'],
  multi: ['High Risk,BBB BETA PLC,09/10/2026,"23:01:24,GMT+07",10/10/2026,SELL,7,60.00,420.00,419.55,\'-0.42,\'-0.03,69.55,NYSE,,'],
  held: ['AAA ALPHA  INC,2,1,100.07,200.15,110.00,220.00,19.85,USD,NASDAQ'],
});

const read = (text: string) => parseWebullStatement(parseCsv(text));
const problem = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof WebullError ? e.problem : String(e);
  }
  return 'none';
};
let batch = 0;
const rowsOf = (statements: WebullStatement[], fx: (d: string) => number | undefined = () => 33): Transaction[] => {
  const t = webullTable(statements, fx);
  const r = mapCsvRowsToDrafts(t.rows, guessCsvMapping(t.headers), 34);
  expect(r.skipped).toBe(0);
  batch += 1;
  return r.drafts.map((d, i) => buildManualTransaction(d, `manual_csv_webull_${batch}`, i));
};
interface Store {
  rows: Transaction[];
  docs: { id: string; docKey: string }[];
}
const NONE: Store = { rows: [], docs: [] };
const importInto = (store: Store, statements: WebullStatement[], splits: { symbol: string; date: string }[] = []): Store => {
  const rows = rowsOf(statements);
  checkWebull(webullMonths(store.docs), splits, rows, statements);
  const id = rows[0]!.documentId;
  return { rows, docs: [{ id, docKey: webullDocKey(statements.map((x) => x.month), id) }] };
};
const costOf = (rows: Transaction[], symbol: string) =>
  Number(runLedger({ transactions: rows, method: 'AVERAGE' }).positions.find((p) => p.symbol === symbol)?.costBasisCcy);
const units = (rows: Transaction[]) =>
  Object.fromEntries(runLedger({ transactions: rows, method: 'FIFO' }).positions.map((p) => [p.symbol, Number(p.units)]));

describe('Webull monthly statement', () => {
  it('reads both column layouts, the minus sign after an apostrophe and the amount paid', () => {
    expect(isWebullStatement(parseCsv(SEP))).toBe(true);
    expect(isWebullStatement(parseCsv('date,symbol\n2026-01-01,VOO'))).toBe(false);
    const s = read(OCT);
    expect(s.trades).toHaveLength(2);
    expect(s.trades[1]).toMatchObject({ date: '2026-10-09', symbol: 'BBB', side: 'SELL', units: 7, net: 419.55, portfolio: 'High Risk' });
    expect(s.trades[1]!.fee).toBeCloseTo(0.45, 9);
    const [, buy] = rowsOf([read(SEP)]).filter((t) => t.symbol === 'AAA');
    expect(buy).toMatchObject({ units: '2', unitPrice: '100.005', impliedFx: '33.0000', userNote: 'Webull 2026-09' });
    expect(buy!.gross.ccy).toBe('200.01');
    expect(buy!.total.ccy).toBe('200.22');
  });

  it('works out the shares held before the first file and leaves no sale without a purchase', () => {
    expect(openingOf(read(SEP)).get('AAA')!.units).toBe(1);
    expect(openingOf(read(SEP)).get('AAA')!.cost).toBeCloseTo(100, 9);
    const oct = openingOf(read(OCT));
    expect(oct.get('BBB')!.cost).toBeCloseTo(350, 9);
    expect(oct.get('AAA')!.cost).toBeCloseTo(300.22, 9);
    const rows = rowsOf([read(OCT)]);
    expect(rows.filter((t) => t.userNote!.endsWith('opening')).map((t) => t.tradeDate)).toEqual(['2026-09-30', '2026-09-30']);
    const ledger = runLedger({ transactions: rows, method: 'FIFO' });
    expect(ledger.warnings).toEqual([]);
    expect(units(rows)).toEqual({ AAA: 2 });
  });

  it('replaces the whole set and wants every month that was there before', () => {
    const oct = importInto(NONE, [read(OCT)]);
    expect(webullMonths(oct.docs)).toEqual(['2026-10']);
    for (const files of [[read(OCT), read(SEP)], [read(SEP), read(OCT)]]) {
      const both = importInto(oct, files);
      expect(units(both.rows)).toEqual({ AAA: 2 });
      expect(both.rows).toHaveLength(5);
      expect(both.rows.filter((t) => t.userNote!.endsWith('opening')).map((t) => t.tradeDate)).toEqual(['2026-08-31', '2026-08-31']);
      expect(webullMonths(both.docs)).toEqual(['2026-09', '2026-10']);
      expect(problem(() => importInto(both, [read(OCT)]))).toBe('CHOOSE_ALL');
      expect(problem(() => importInto(both, [read(SEP)]))).toBe('CHOOSE_ALL');
    }
    expect(webullMonths([{ id: 'manual_csv_1', docKey: 'webull:2026-01:x' }])).toEqual([]);
  });

  it('refuses rows that do not end at the holdings of the newest month', () => {
    const rows = rowsOf([read(OCT)]);
    expect(problem(() => checkWebull([], [], rows.slice(1), [read(OCT)]))).toBe('UNITS');
    const nearly = rows.map((t) => (t.symbol === 'AAA' && t.type === 'BUY' ? { ...t, units: '3.001' } : t));
    expect(problem(() => checkWebull([], [], nearly, [read(OCT)]))).toBe('UNITS');
  });

  it('uses the rate of the trade day and leaves it open when there is none', () => {
    const t = webullTable([read(OCT)], (d) => (d === '2026-10-09' ? 32.5 : undefined));
    expect(t.rows.find((r) => r[0] === '2026-10-09')![7]).toBe('32.5');
    expect(t.rows.find((r) => r[0] === '2026-10-12')![7]).toBe('');
  });

  it('remembers the rate of rows stored before', () => {
    const rows = rowsOf([read(OCT)], () => 31.25);
    expect(storedRates(rows).get('2026-10-09')).toBe(31.25);
    expect(storedRates(rows.map((t) => ({ ...t, documentId: 'dime' }))).size).toBe(0);
  });

  it('prefers a fresh weekly rate, then the stored one, and never an old one', () => {
    const series = { rows: [['2026-06-01', 29]] as [string, number][], fetchedOn: '2026-06-10' };
    const stored = new Map([['2026-06-12', 31], ['2026-08-03', 32]]);
    expect(rateOn(series, stored, '2026-06-12')).toBe(29);
    expect(rateOn(series, stored, '2026-06-15')).toBe(29);
    expect(rateOn(series, stored, '2026-06-16')).toBeUndefined();
    expect(rateOn(series, stored, '2026-08-03')).toBe(32);
    expect(rateOn(series, new Map(), '2026-05-20')).toBeUndefined();
    expect(rateOn(undefined, stored, '2026-08-03')).toBe(32);
  });

  it('refuses instead of importing something wrong', () => {
    expect(problem(() => read(SEP.replace('200.22', '201.22')))).toBe('BAD_ROW');
    expect(problem(() => read(SEP.replace("'-0.20", 'n/a')))).toBe('BAD_ROW');
    expect(problem(() => read(SEP.replace('03/09/2026', '31/09/2026')))).toBe('BAD_ROW');
    expect(problem(() => read(SEP.replace('Net Amount', 'Net')))).toBe('COLUMNS');
    expect(problem(() => read(SEP.replace('Monthly', 'Daily')))).toBe('NOT_MONTHLY');
    expect(problem(() => read(SEP.replace('Currency: USD', 'Currency: HKD')))).toBe('CURRENCY');
    expect(problem(() => read(file('2026-09', { options: [T, 'X'.concat(T)] })))).toBe('OPTIONS');
    expect(problem(() => read(SEP.slice(0, SEP.indexOf('PORTFOLIO SUMMARY'))))).toBe('NO_SUMMARY');
    expect(problem(() => webullTable([read(SEP), read(SEP)], () => 33))).toBe('SAME_MONTH');
    const nov = file('2026-11', { held: ['AAA ALPHA  INC,2,1,100.07,200.15,110.00,220.00,19.85,USD,NASDAQ'] });
    const nov9 = nov.replace('INC,2,1', 'INC,9,1');
    expect(problem(() => webullTable([read(SEP), read(nov)], () => 33))).toBe('MONTH_GAP');
    expect(problem(() => webullTable([read(OCT), read(nov9)], () => 33))).toBe('UNITS');
    expect(units(importInto(NONE, [read(SEP), read(OCT), read(nov)]).rows)).toEqual({ AAA: 2 });
    expect(problem(() => openingOf(read(file('2026-09', {
      trades: ["AAA ALPHA  INC,03/09/2026,04/09/2026,BUY,2,100.00,200.00,'0.00,'0.00,200.00,"],
      held: ['AAA ALPHA  INC,1,1,100.00,100.00,100.00,100.00,0.00,USD,NASDAQ'],
    }))))).toBe('OPENING');
  });

  it('asks when a typed or generic row may be a Webull trade, in both directions', () => {
    const sep = importInto(NONE, [read(SEP)]);
    const months = webullMonths(sep.docs);
    const typed = (x: Partial<Transaction>) => ({ ...sep.rows[1]!, id: 'typed', documentId: 'manual_csv_1', userNote: 'dca', ...x });
    for (const row of [
      typed({ symbol: 'AAA', tradeDate: '2026-09-03', unitPrice: '100.01' }),
      typed({ symbol: 'AAA', tradeDate: '2026-01-15', units: '3' }),
      typed({ symbol: 'BBB', tradeDate: '2026-10-01', documentId: 'manual_entry_2026-10' }),
    ]) {
      expect(maybeTwice(sep.rows, [row], months)).toEqual([row]);
      expect(maybeTwice([row], sep.rows, months)).toEqual([row]);
    }
    for (const row of [
      typed({ symbol: 'AAA', tradeDate: '2026-10-02' }),
      typed({ symbol: 'ZZZ' }),
      typed({ symbol: 'AAA', documentId: 'dime' }),
      typed({ symbol: 'AAA', excludedReason: 'VOIDED' }),
    ]) {
      expect(maybeTwice(sep.rows, [row], months)).toEqual([]);
      expect(maybeTwice([row], sep.rows, months)).toEqual([]);
    }
    const two = [typed({ symbol: 'AAA' }), typed({ symbol: 'BBB' })];
    expect(maybeTwice(sep.rows, two, months)).toEqual(two);
    expect(maybeTwice(sep.rows, sep.rows, months)).toEqual([]);
    expect(maybeTwice([typed({ symbol: 'AAA' })], [], [])).toEqual([]);
  });

  it('adds one symbol held in both tables and refuses what it does not know in them', () => {
    const both = SEP.replace('BBB BETA PLC,7,1', 'AAA ALPHA  INC,7,1');
    expect(read(both).closing.get('AAA')).toMatchObject({ units: 10 });
    expect(read(both).closing.get('AAA')!.cost).toBeCloseTo(650.22, 9);
    expect(problem(() => read(SEP.replace('BBB BETA PLC,7,1,', 'BBB BETA PLC,7,100,')))).toBe('BAD_ROW');
    expect(problem(() => read(OCT.replace('69.55,NYSE,,', '69.55,NYSE,,Cancelled')))).toBe('BAD_ROW');
    expect(problem(() => read(SEP.replace('29.78,USD', '29.78,HKD')))).toBe('CURRENCY');
    expect(problem(() => read(SEP.replace('200.01,', '200.09,')))).toBe('BAD_ROW');
    expect(problem(() => read(SEP.replace("100.01,200.01,'-0.20,'-0.01,200.22", "100.01,100.01,'-0.20,'-0.01,100.22")))).toBe('BAD_ROW');
    expect(problem(() => read(SEP.slice(0, SEP.lastIndexOf('Multi Portfolio-Stocks'))))).toBe('NO_SUMMARY');
  });

  it('takes a trade of the first of the next month but no other day outside the month', () => {
    expect(read(SEP.replace('03/09/2026', '01/10/2026')).trades[0]!.date).toBe('2026-10-01');
    for (const day of ['28/08/2026', '02/10/2026', '10/09/2062']) {
      expect(problem(() => read(SEP.replace('03/09/2026', day)))).toBe('BAD_ROW');
    }
  });

  it('keeps equal fills of two monthly files', () => {
    const buy = "AAA ALPHA  INC,01/10/2026,02/10/2026,BUY,1,200.00,200.00,'0.00,'0.00,200.00,";
    const held = (n: number) => [`AAA ALPHA  INC,${n},1,200.00,${n * 200}.00,200.00,${n * 200}.00,0.00,USD,NASDAQ`];
    const sep = read(file('2026-09', { trades: [buy], held: held(1) }));
    const oct = read(file('2026-10', { trades: [buy], held: held(2) }));
    expect(units(importInto(NONE, [sep, oct]).rows)).toEqual({ AAA: 2 });
  });

  it('keeps trades of a portfolio named opening', () => {
    const s = importInto(NONE, [read(SEP), read(OCT.replace('High Risk', 'opening'))]);
    expect(units(s.rows)).toEqual({ AAA: 2 });
    expect(s.rows).toHaveLength(5);
    expect(s.rows.at(-1)!.userNote).toBe('Webull 2026-10 (opening)');
  });

  it('checks the cost against the month before and keeps free shares', () => {
    const near = (cost: string) => read(OCT.replace('INC,2,1,100.07,200.15', `INC,2,1,100.07,${cost}`));
    expect(problem(() => webullTable([read(SEP), near('202.45')], () => 33))).toBe('none');
    expect(problem(() => webullTable([read(SEP), near('202.95')], () => 33))).toBe('COST');
    const wrong = read(OCT.replace('INC,2,1,100.07,200.15', 'INC,2,1,450.07,900.15'));
    expect(problem(() => webullTable([read(SEP), wrong], () => 33))).toBe('COST');
    const free = read(file('2026-09', { held: ['FREE GIFT INC,1,1,0.00,0.00,5.00,5.00,5.00,USD,NASDAQ'] }));
    const s = importInto(NONE, [free]);
    expect(units(s.rows)).toEqual({ FREE: 1 });
    expect(costOf(s.rows, 'FREE')).toBe(0);
    const negative = read(OCT.replace('1198.72,1098.65', '1198.72,9098.65'));
    expect(problem(() => openingOf(negative))).toBe('OPENING');
  });

  it('refuses a month with a known split of a stock in it', () => {
    expect(problem(() => importInto(NONE, [read(SEP)], [{ symbol: 'AAA', date: '2026-09-15' }]))).toBe('SPLIT');
    expect(problem(() => importInto(NONE, [read(SEP)], [{ symbol: 'ZZZ', date: '2026-09-15' }]))).toBe('none');
    expect(problem(() => importInto(NONE, [read(SEP)], [{ symbol: 'AAA', date: '2026-08-15' }]))).toBe('none');
  });
});
