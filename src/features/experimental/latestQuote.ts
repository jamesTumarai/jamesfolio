import { z } from 'zod';
import { guardSignal, isOffline } from './fetchGuard';
import { quoteKey } from './priceKey';
import { hasNewer, readSeries, writeSeries } from './priceStore';
import { parseResponse, PriceError, slot, TWELVE_DATA_ORIGIN } from './twelveData';

const quoteSchema = z.object({
  datetime: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  close: z.string(),
  timestamp: z.number().optional(),
  last_quote_at: z.number().optional(),
});

export interface Quote {
  day: string;
  price: number;
  at?: number;
}

export function parseQuote(body: unknown): Quote {
  const ok = quoteSchema.safeParse(body);
  if (!ok.success) {
    parseResponse(body);
    throw new PriceError('BAD_RESPONSE', 'Unexpected response');
  }
  const price = Number(ok.data.close);
  if (!Number.isFinite(price) || price <= 0) throw new PriceError('BAD_RESPONSE', 'No price');
  const at = ok.data.last_quote_at ?? ok.data.timestamp;
  return { day: ok.data.datetime.slice(0, 10), price, ...(at ? { at: at * 1000 } : {}) };
}

async function request(symbol: string, exchange: string | undefined, apiKey: string): Promise<Quote> {
  await slot();
  if (isOffline()) throw new PriceError('OFFLINE', 'Offline');
  const url = new URL('/quote', TWELVE_DATA_ORIGIN);
  url.search = new URLSearchParams({ symbol, ...(exchange ? { exchange } : {}), apikey: apiKey }).toString();
  const guard = guardSignal();
  let body: unknown;
  try {
    const res = await fetch(url, { signal: guard.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    body = await res.json();
  } catch (e) {
    if (guard.timedOut()) throw new PriceError('TIMEOUT', 'Timed out');
    throw new PriceError('NETWORK', e instanceof Error ? e.message : 'Network error');
  } finally {
    guard.release();
  }
  return parseQuote(body);
}

const FX_SYMBOL = 'USD/THB';

const notFound = (e: unknown) => e instanceof PriceError && e.kind === 'NOT_FOUND';

export async function refreshQuotes(
  wanted: readonly { symbol: string; exchange?: string }[],
  apiKey: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ missing: string[] }> {
  const missing: string[] = [];
  let done = 0;
  onProgress?.(0, wanted.length);
  for (const { symbol, exchange } of wanted) {
    try {
      const q = await request(symbol, exchange, apiKey).catch((e: unknown) => {
        if (exchange && notFound(e)) return request(symbol, undefined, apiKey);
        throw e;
      });
      if (!hasNewer(await readSeries(quoteKey(symbol)), q.day, q.at)) {
        await writeSeries({
          key: quoteKey(symbol),
          from: q.day,
          fetchedOn: q.day,
          rows: [[q.day, q.price]],
          ...(q.at ? { at: q.at } : {}),
        });
      }
    } catch (e) {
      if (!notFound(e) && symbol !== FX_SYMBOL) throw e;
      missing.push(symbol);
    }
    done += 1;
    onProgress?.(done, wanted.length);
  }
  return { missing };
}
