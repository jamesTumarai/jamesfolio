import type { SourceDocument, Transaction, TxType } from '@/domain/types';
import type { Dividend } from '@/domain/tax/types';
import { parseOptionSymbol } from '@/domain/options';
import { SHARES_PER_CONTRACT } from '@/domain/insurance';

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

export interface CsvMapping {
  date: number;
  symbol: number;
  type: number;
  units: number;
  price: number;
  fee: number;
  currency: number;
  fx: number;
  note: number;
}

export interface ManualTradeDraft {
  tradeDate: string;
  symbol: string;
  type: 'BUY' | 'SEL';
  market: 'OFFSHORE' | 'TH';
  units: number;
  unitPrice: number;
  fee: number;
  currency: 'USD' | 'THB';
  fx: number;
  note?: string;
}

export type DividendDraft = Pick<Dividend, 'symbol' | 'payDate' | 'grossUSD' | 'whtUSD' | 'fxAtPay' | 'note'>;

/** RFC-4180 aware CSV parser (handles quoted commas, escaped quotes, BOM, CRLF/LF). */
export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  const headers = rows[0] ?? [];
  return { headers, rows: rows.slice(1) };
}

/** Best-guess column indices for standard brokerage CSV exports (IBKR, Webull, InnovestX, generic). */
export function guessCsvMapping(headers: string[]): CsvMapping {
  const find = (re: RegExp) => headers.findIndex((h) => re.test(h.toLowerCase()));
  return {
    date: find(/date|time|วันที่|trade.?date/),
    symbol: find(/symbol|ticker|stock|หลักทรัพย์|code/),
    type: find(/type|side|action|buy.?sell|ประเภท/),
    units: find(/qty|quantity|units|shares|volume|จำนวน/),
    price: find(/price|avg.?price|ราคา/),
    fee: find(/fee|comm|commission|ค่าธรรมเนียม/),
    currency: find(/ccy|currency|สกุล/),
    fx: find(/fx|rate|exchange|อัตราแลกเปลี่ยน/),
    note: find(/note|memo|comment|หมายเหตุ/),
  };
}

function normalizeIsoDate(raw: string): string | null {
  const s = raw.trim().replace(/\//g, '-');
  // YYYY-MM-DD (optionally with timestamp)
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) {
    let y = Number(iso[1]);
    if (y > 2400) y -= 543; // Buddhist Era support
    return `${y}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`;
  }
  // DD-MM-YYYY
  const dmy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(s);
  if (dmy) {
    let y = Number(dmy[3]);
    if (y > 2400) y -= 543;
    return `${y}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`;
  }
  return null;
}

function normalizeSide(raw: string): 'BUY' | 'SEL' | null {
  const s = raw.trim().toUpperCase();
  if (s === 'BUY' || s === 'B' || s === 'BOT' || s === 'ซื้อ' || s.startsWith('BUY')) return 'BUY';
  if (s === 'SEL' || s === 'SELL' || s === 'S' || s === 'SLD' || s === 'ขาย' || s.startsWith('SELL')) return 'SEL';
  return null;
}

const isDividendRow = (raw: string): boolean => /^(DIV|ปันผล|เงินปันผล)/i.test(raw.trim());

function cleanNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[฿$,\s]/g, '');
  const v = Number(cleaned);
  return Number.isFinite(v) ? v : 0;
}

export function mapCsvRowsToDrafts(
  rows: string[][],
  mapping: CsvMapping,
  defaultFx = 34,
): { drafts: ManualTradeDraft[]; dividends: DividendDraft[]; skipped: number } {
  const drafts: ManualTradeDraft[] = [];
  const dividends: DividendDraft[] = [];
  let skipped = 0;

  for (const r of rows) {
    const get = (idx: number) => (idx >= 0 ? (r[idx] ?? '') : '');
    const tradeDate = normalizeIsoDate(get(mapping.date));
    const symbol = get(mapping.symbol).trim().toUpperCase();
    if (isDividendRow(get(mapping.type))) {
      const gross = Math.abs(cleanNumber(get(mapping.units)) || 1) * Math.abs(cleanNumber(get(mapping.price)));
      const wht = Math.abs(cleanNumber(get(mapping.fee)));
      const thb = get(mapping.currency).trim().toUpperCase() === 'THB';
      if (!tradeDate || !symbol || thb || !(gross > 0) || wht > gross) skipped += 1;
      else {
        dividends.push({
          symbol,
          payDate: tradeDate,
          grossUSD: gross.toFixed(2),
          whtUSD: wht.toFixed(2),
          fxAtPay: String(cleanNumber(get(mapping.fx)) || defaultFx),
          note: get(mapping.note).trim() || undefined,
        });
      }
      continue;
    }
    const side = mapping.type >= 0 ? normalizeSide(get(mapping.type)) : 'BUY';
    const rawUnits = cleanNumber(get(mapping.units));
    const units = Math.abs(rawUnits);
    const multiplier = parseOptionSymbol(symbol) ? SHARES_PER_CONTRACT : 1;
    const unitPrice = Math.abs(cleanNumber(get(mapping.price))) * multiplier;
    if (!tradeDate || !symbol || !side || !(units > 0) || !(unitPrice > 0)) {
      skipped += 1;
      continue;
    }
    const rawCcy = get(mapping.currency).trim().toUpperCase();
    const currency: 'USD' | 'THB' = rawCcy === 'THB' ? 'THB' : 'USD';
    const market: 'OFFSHORE' | 'TH' = currency === 'THB' ? 'TH' : 'OFFSHORE';
    const fx = currency === 'THB' ? 1 : cleanNumber(get(mapping.fx)) || defaultFx;
    const fee = Math.abs(cleanNumber(get(mapping.fee)));
    const note = get(mapping.note).trim() || undefined;
    drafts.push({ tradeDate, symbol, type: side, market, units, unitPrice, fee, currency, fx, note });
  }
  return { drafts, dividends, skipped };
}

export function dropAlreadyImported<T>(rows: readonly T[], stored: readonly T[], keyOf: (row: T) => string): T[] {
  const left = new Map<string, number>();
  for (const r of stored) left.set(keyOf(r), (left.get(keyOf(r)) ?? 0) + 1);
  return rows.filter((r) => {
    const n = left.get(keyOf(r)) ?? 0;
    if (n > 0) left.set(keyOf(r), n - 1);
    return n === 0;
  });
}

export const tradeRowKey = (t: Pick<Transaction, 'tradeDate' | 'symbol' | 'type' | 'units' | 'unitPrice'>): string =>
  [t.tradeDate, t.symbol, t.type, Number(t.units), Number(t.unitPrice)].join('|');

export const dividendRowKey = (d: Pick<Dividend, 'payDate' | 'symbol' | 'grossUSD'>): string =>
  [d.payDate, d.symbol, Number(d.grossUSD)].join('|');

export function buildManualTransaction(draft: ManualTradeDraft, documentId: string, idx: number): Transaction {
  const uid = `manual_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`;
  const grossCcy = draft.units * draft.unitPrice;
  const fx = draft.currency === 'THB' ? 1 : draft.fx || 34;
  const grossTHB = grossCcy * fx;
  const feeCcy = draft.fee;
  const feeTHB = feeCcy * fx;
  const totalCcy = draft.type === 'BUY' ? grossCcy + feeCcy : Math.max(0, grossCcy - feeCcy);
  const totalTHB = totalCcy * fx;
  const type: TxType = draft.type;
  const option = parseOptionSymbol(draft.symbol);

  return {
    id: uid,
    dedupeKey: `manual:${uid}`,
    tradeKey: `manual:${draft.tradeDate}:${draft.symbol}:${uid}`,
    documentId,
    orderId: `MAN${String(idx + 1).padStart(4, '0')}`,
    market: draft.market,
    instrument: option ? 'OPTION' : 'STOCK',
    ...(option ? { option } : {}),
    tradeDate: draft.tradeDate,
    settlementDate: draft.tradeDate,
    type,
    symbol: draft.symbol.toUpperCase(),
    units: draft.units.toFixed(7).replace(/\.?0+$/, ''),
    unitPrice: draft.unitPrice.toFixed(4).replace(/\.?0+$/, ''),
    effectivePrice: draft.unitPrice.toFixed(4).replace(/\.?0+$/, ''),
    currency: draft.currency,
    gross: { ccy: grossCcy.toFixed(2), thb: grossTHB.toFixed(2) },
    feeInclVat: { ccy: feeCcy.toFixed(2), thb: feeTHB.toFixed(2) },
    withholdingTax: { ccy: '0', thb: '0' },
    total: { ccy: totalCcy.toFixed(2), thb: totalTHB.toFixed(2) },
    impliedFx: draft.currency === 'USD' ? fx.toFixed(4) : undefined,
    rowWarnings: [],
    userNote: draft.note,
    manualOverride: true,
  };
}

export function buildManualDocument(docId: string, fileName: string, rows: Transaction[]): SourceDocument {
  const now = new Date().toISOString();
  return {
    id: docId,
    fileName,
    fileSize: 0,
    docKey: `manual:${docId}`,
    importedAt: now,
    importBatchId: docId,
    docType: 'OFFSHORE_CONFIRMATION_NOTE',
    parserId: 'jamesfolio-manual-csv',
    parserVersion: 1,
    parseStatus: 'parsed',
    encrypted: false,
    pageCount: 1,
    effectiveDate: rows[0]?.tradeDate ?? now.slice(0, 10),
    validation: { issues: [] },
    status: 'OK',
    parsedRows: rows,
  };
}

export const CSV_TEMPLATE = [
  'date,symbol,type,units,price,fee,currency,fx,note',
  '2026-01-15,VOO,BUY,1.5,540.25,0.50,USD,33.80,Monthly DCA',
  '2026-02-15,NVDA,BUY,5,132.00,0.45,USD,34.10,Dip buy',
  '2026-03-10,AAPL,SEL,2,228.50,0.35,USD,33.90,Trim position',
  '2026-03-12,AAPL270319P00200000,BUY,1,4.10,0.50,USD,33.90,Option: price per share',
  '2026-03-31,AAPL,DIV,2,0.26,0.08,USD,33.90,Dividend: per share; fee = tax withheld',
].join('\n');
