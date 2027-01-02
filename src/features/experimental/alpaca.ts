import { z } from 'zod';
import { readPref, writePref } from '@/lib/safeStorage';
import { guardSignal, isOffline } from './fetchGuard';
import { newYorkDate } from './massive';
import { quoteKey } from './priceKey';
import { hasNewer, readSeriesMany, writeSeriesMany, type PriceSeriesRow } from './priceStore';
import { PriceError, readConsent } from './twelveData';

export const ALPACA_ORIGIN = 'https://data.alpaca.markets';
const KEY_PREF = 'emidnote.experimental.alpacaKey';
const SYMBOL = /^[A-Z]{1,5}(\.[A-Z]{1,2})?$/;

export interface AlpacaKey {
  id: string;
  secret: string;
}

const NONE: AlpacaKey = { id: '', secret: '' };

export const isPaperId = (id: string): boolean => /^PK[A-Z0-9]+$/.test(id.trim());

export function readAlpacaKey(): AlpacaKey {
  const k = readPref<Partial<AlpacaKey> | null>(KEY_PREF, null);
  return typeof k?.id === 'string' && typeof k.secret === 'string' ? { id: k.id, secret: k.secret } : NONE;
}

export function writeAlpacaKey(id: string, secret: string): boolean {
  if (id.trim() && !isPaperId(id)) return false;
  writePref(KEY_PREF, id.trim() ? { id: id.trim(), secret: secret.trim() } : NONE);
  return true;
}

export const alpacaReady = (): boolean => {
  const k = readAlpacaKey();
  return readConsent() && isPaperId(k.id) && !!k.secret;
};

const tradeSchema = z.object({
  latestTrade: z.object({ p: z.number().positive(), t: z.string(), u: z.string().optional() }),
});

export interface LiveTrade {
  symbol: string;
  price: number;
  at: number;
}

export function parseSnapshots(body: unknown): LiveTrade[] {
  const all = z.record(z.string(), z.unknown()).safeParse(body);
  if (!all.success) throw new PriceError('BAD_RESPONSE', 'Unexpected response');
  return Object.entries(all.data).flatMap(([symbol, raw]) => {
    const one = tradeSchema.safeParse(raw);
    if (!one.success || one.data.latestTrade.u) return [];
    const at = Date.parse(one.data.latestTrade.t);
    return Number.isFinite(at) ? [{ symbol, price: one.data.latestTrade.p, at }] : [];
  });
}

async function ask(symbols: readonly string[], key: AlpacaKey, signal?: AbortSignal): Promise<LiveTrade[] | string> {
  if (isOffline()) throw new PriceError('OFFLINE', 'Offline');
  const url = new URL('/v2/stocks/snapshots', ALPACA_ORIGIN);
  url.search = new URLSearchParams({ symbols: symbols.join(','), feed: 'iex' }).toString();
  const guard = guardSignal(signal);
  try {
    const res = await fetch(url, {
      signal: guard.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'APCA-API-KEY-ID': key.id, 'APCA-API-SECRET-KEY': key.secret },
    });
    if (res.status === 401 || res.status === 403) throw new PriceError('KEY', 'Alpaca key refused');
    if (res.status === 429) throw new PriceError('LIMIT', 'Alpaca quota reached');
    if (res.status !== 200 && res.status !== 400) throw new PriceError('BAD_RESPONSE', `HTTP ${res.status}`);
    const body: unknown = await res.json().catch((e: unknown) => {
      if (guard.signal.aborted) throw e;
      throw new PriceError('BAD_RESPONSE', 'Not JSON');
    });
    if (res.status === 200) return parseSnapshots(body);
    const refused = /invalid symbol: (\S+)/.exec(String((body as { message?: unknown } | null)?.message))?.[1];
    if (refused && symbols.includes(refused)) return refused;
    throw new PriceError('BAD_RESPONSE', 'HTTP 400');
  } catch (e) {
    if (e instanceof PriceError || signal?.aborted) throw e;
    if (guard.timedOut()) throw new PriceError('TIMEOUT', 'Timed out');
    throw new PriceError('NETWORK', e instanceof Error ? e.message : 'Network error');
  } finally {
    guard.release();
  }
}

export function quoteRow(trade: LiveTrade, stored: PriceSeriesRow | undefined): PriceSeriesRow | null {
  const day = newYorkDate(new Date(trade.at));
  if (stored?.at === trade.at || hasNewer(stored, day, trade.at)) return null;
  return { key: quoteKey(trade.symbol), from: day, fetchedOn: day, rows: [[day, trade.price]], at: trade.at };
}

export async function refreshAlpaca(
  symbols: readonly string[],
  signal?: AbortSignal,
): Promise<{ missing: string[]; newest: number }> {
  if (!alpacaReady()) throw new PriceError('KEY', 'No usable Alpaca key or no consent');
  const key = readAlpacaKey();
  let wanted = [...new Set(symbols)].filter((s) => SYMBOL.test(s));
  let trades: LiveTrade[] = [];
  while (wanted.length > 0) {
    const got = await ask(wanted, key, signal);
    if (typeof got !== 'string') {
      trades = got.filter((t) => wanted.includes(t.symbol));
      break;
    }
    wanted = wanted.filter((s) => s !== got);
  }
  const stored = await readSeriesMany(trades.map((t) => quoteKey(t.symbol)));
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  const rows = trades.flatMap((t, i) => quoteRow(t, stored[i]) ?? []);
  if (rows.length > 0) await writeSeriesMany(rows);
  const found = new Set(trades.map((t) => t.symbol));
  return { missing: symbols.filter((s) => !found.has(s)), newest: Math.max(0, ...trades.map((t) => t.at)) };
}
