import type { ISODate, OptionInfo, Transaction } from './types';

export type OptionMode = 'all' | 'group' | 'exclude' | 'only';

/** Virtual ticker key when all option contracts are folded into a single bucket. */
export const OPTIONS_BUCKET = 'OPTIONS';

const OCC_RE = /^([A-Z]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/;

/** Parse an OCC 21-char US equity option symbol (e.g. SOFI250926C00029000). */
export function parseOptionSymbol(symbol: string): OptionInfo | null {
  const m = OCC_RE.exec(symbol.trim().toUpperCase());
  if (!m) return null;
  const [, underlying, yy, mm, dd, right, strikeRaw] = m;
  const strikeNum = Number(strikeRaw) / 1000;
  return {
    underlying: underlying!,
    expiry: `20${yy}-${mm}-${dd}`,
    right: right as 'C' | 'P',
    strike: Number.isInteger(strikeNum) ? String(strikeNum) : strikeNum.toFixed(2).replace(/0$/, ''),
    occSymbol: symbol.trim().toUpperCase(),
  };
}

export function isOptionSymbol(symbol: string): boolean {
  return OCC_RE.test(symbol.trim().toUpperCase());
}

export function isOptionTx(t: Pick<Transaction, 'instrument' | 'symbol' | 'option'>): boolean {
  return t.instrument === 'OPTION' || Boolean(t.option) || isOptionSymbol(t.symbol);
}

/** True when an OCC option's expiry date is strictly before `asOf` (expired worthless if still open). */
export function isOptionExpired(symbol: string, asOf: ISODate): boolean {
  const info = parseOptionSymbol(symbol);
  if (!info) return false;
  return info.expiry < asOf;
}

/** Extract underlying symbol for an option, else return the stock symbol as-is. */
export function underlyingOf(symbol: string): string {
  return parseOptionSymbol(symbol)?.underlying ?? symbol;
}

/**
 * Human-readable compact label for OCC option symbols on charts & tables:
 * e.g. `SOFI250926C00029000` -> `SOFI $29C 26/09/25`. Non-options are returned untouched.
 */
export function formatOptionLabel(symbol: string, compact = false): string {
  if (symbol === OPTIONS_BUCKET) return 'OPTIONS';
  const info = parseOptionSymbol(symbol);
  if (!info) return symbol;
  const [yyyy, mm, dd] = info.expiry.split('-');
  const yy = (yyyy ?? '').slice(2);
  const strike = Number(info.strike);
  const strikeStr = Number.isInteger(strike) ? String(strike) : strike.toFixed(1);
  if (compact) return `${info.underlying} $${strikeStr}${info.right} ${mm}/${yy}`;
  return `${info.underlying} $${strikeStr}${info.right} ${dd}/${mm}/${yy}`;
}
