import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  alpacaReady,
  isPaperId,
  parseSnapshots,
  quoteRow,
  readAlpacaKey,
  refreshAlpaca,
  writeAlpacaKey,
} from '@/features/experimental/alpaca';
import { clearPrices, readSeries, writeSeries } from '@/features/experimental/priceStore';
import { storeWeeks, weeklyCloses, writeConsent } from '@/features/experimental/twelveData';
import { endOfDayCloseAt, liveCloseAt, newYorkClose } from '@/features/experimental/closeTime';
import { refreshQuotes } from '@/features/experimental/latestQuote';
import { readMarketPrices } from '@/features/dashboard/marketPrices';
import { closeOn } from '@/features/dashboard/pnlModel';

const snap = (p: number, t: string, extra = {}) => ({ latestTrade: { p, t, x: 'V', ...extra } });
const reply = (body: unknown, status = 200) => ({ status, json: async () => body }) as Response;

beforeEach(async () => {
  const box = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => void box.set(k, v),
  });
  await clearPrices();
});
afterEach(() => vi.unstubAllGlobals());

describe('Alpaca key', () => {
  it('accepts only paper keys and needs the consent and the secret', () => {
    expect(isPaperId(' PKTEST1 ')).toBe(true);
    expect(isPaperId('AKLIVE1')).toBe(false);
    expect(writeAlpacaKey('AKLIVE1', 's')).toBe(false);
    expect(readAlpacaKey()).toEqual({ id: '', secret: '' });
    expect(writeAlpacaKey('PKTEST1', '')).toBe(true);
    writeConsent(true);
    expect(alpacaReady()).toBe(false);
    writeAlpacaKey(' PKTEST1 ', ' s ');
    expect(readAlpacaKey()).toEqual({ id: 'PKTEST1', secret: 's' });
    expect(alpacaReady()).toBe(true);
    writeConsent(false);
    expect(alpacaReady()).toBe(false);
    writeAlpacaKey('', 's');
    expect(readAlpacaKey()).toEqual({ id: '', secret: '' });
  });
});

describe('Alpaca prices', () => {
  beforeEach(() => {
    writeAlpacaKey('PKTEST1', 'SECRET');
    writeConsent(true);
  });

  it('reads the last trade and skips symbols without a usable one', () => {
    const at = Date.parse('2026-12-29T21:09:42.289Z');
    expect(
      parseSnapshots({
        NVDA: snap(140.19, '2026-12-29T21:09:42.289194523Z'),
        A: snap(0, '2026-12-29T21:09:42Z'),
        B: snap(5, 'x'),
        C: null,
        D: { latestTrade: null },
        E: snap(5, '2026-12-29T21:09:42Z', { u: 'canceled' }),
      }),
    ).toEqual([{ symbol: 'NVDA', price: 140.19, at }]);
    expect(() => parseSnapshots([1])).toThrow();
  });

  it('dates a trade in New York and never replaces a newer price', () => {
    const at = Date.parse('2026-12-30T01:30:00Z');
    const row = quoteRow({ symbol: 'NVDA', price: 140, at }, undefined)!;
    expect(row).toEqual({ key: 'NVDA|quote', from: '2026-12-29', fetchedOn: '2026-12-29', rows: [['2026-12-29', 140]], at });
    const next = { symbol: 'NVDA', price: 141, at: at + 1 };
    expect(quoteRow(next, row)?.rows).toEqual([['2026-12-29', 141]]);
    expect(quoteRow({ ...next, at }, row)).toBeNull();
    expect(quoteRow(next, { ...row, rows: [['2026-12-30', 139]], at: undefined })).toBeNull();
    expect(quoteRow(next, { ...row, rows: [['2026-12-28', 139]], at: at + 9 })?.at).toBe(at + 1);
  });

  it('asks the price host once for all symbols, with the key only in the headers', async () => {
    const fetch = vi.fn(async (..._a: [URL, RequestInit]) => reply({ NVDA: snap(140, '2026-12-29T15:00:00Z') }));
    vi.stubGlobal('fetch', fetch);
    const r = await refreshAlpaca(['NVDA', 'BRK.B', 'NVDA260117P00100000']);
    expect(r).toEqual({ missing: ['BRK.B', 'NVDA260117P00100000'], newest: Date.parse('2026-12-29T15:00:00Z') });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url.href).toBe('https://data.alpaca.markets/v2/stocks/snapshots?symbols=NVDA%2CBRK.B&feed=iex');
    expect(init.method).toBeUndefined();
    expect(init.headers).toEqual({ 'APCA-API-KEY-ID': 'PKTEST1', 'APCA-API-SECRET-KEY': 'SECRET' });
    expect((await readSeries('NVDA|quote'))?.rows).toEqual([['2026-12-29', 140]]);
  });

  it('drops a refused symbol and asks again for the rest', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply({ message: 'code=400, message=invalid symbol: OLD' }, 400))
      .mockResolvedValueOnce(reply({ NVDA: snap(140, '2026-12-29T15:00:00Z') }));
    vi.stubGlobal('fetch', fetch);
    expect((await refreshAlpaca(['OLD', 'NVDA'])).missing).toEqual(['OLD']);
    expect(String(fetch.mock.calls[1]![0])).toContain('symbols=NVDA&');
  });

  it('keeps the stored price when the answer is older', async () => {
    const stored = { key: 'NVDA|quote', from: '2026-12-29', fetchedOn: '2026-12-29', rows: [['2026-12-29', 150]] as [string, number][], at: Date.parse('2026-12-29T16:00:00Z') };
    await writeSeries(stored);
    vi.stubGlobal('fetch', async () => reply({ NVDA: snap(140, '2026-12-29T15:00:00Z') }));
    await refreshAlpaca(['NVDA']);
    expect(await readSeries('NVDA|quote')).toEqual(stored);
  });

  it('sends nothing without the consent or with a planted live key', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    writeConsent(false);
    await expect(refreshAlpaca(['NVDA'])).rejects.toMatchObject({ kind: 'KEY' });
    writeConsent(true);
    localStorage.setItem('emidnote.experimental.alpacaKey', '{"id":"AKLIVE1","secret":"s"}');
    await expect(refreshAlpaca(['NVDA'])).rejects.toMatchObject({ kind: 'KEY' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stores nothing after an abort', async () => {
    const ctl = new AbortController();
    vi.stubGlobal('fetch', async () => {
      ctl.abort();
      return reply({ NVDA: snap(140, '2026-12-29T15:00:00Z') });
    });
    await expect(refreshAlpaca(['NVDA'], ctl.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(await readSeries('NVDA|quote')).toBeUndefined();
  });

  it('is not replaced by an older Twelve Data quote', async () => {
    vi.stubGlobal('fetch', async () => reply({ NVDA: snap(140, '2026-12-29T15:00:00Z') }));
    await refreshAlpaca(['NVDA']);
    const twelve = async (day: string, close: string, at: string) => {
      vi.stubGlobal('fetch', async () => reply({ datetime: day, close, last_quote_at: Date.parse(at) / 1000 }));
      await refreshQuotes([{ symbol: 'NVDA' }], 'K');
      return (await readSeries('NVDA|quote'))?.rows[0]?.[1];
    };
    expect(await twelve('2026-12-28', '130', '2026-12-28T21:00:00Z')).toBe(140);
    expect(await twelve('2026-12-29', '131', '2026-12-29T14:00:00Z')).toBe(140);
    expect(await twelve('2026-12-29', '142', '2026-12-29T16:00:00Z')).toBe(142);
  });

  it('knows when a stored weekly close was made', () => {
    expect(newYorkClose('2026-12-18')).toBe(Date.parse('2026-12-18T21:00:00Z'));
    expect(newYorkClose('2026-07-10')).toBe(Date.parse('2026-07-10T20:00:00Z'));
    const now = Date.parse('2026-12-17T17:30:00Z');
    expect(liveCloseAt('2026-12-14', now)).toBe(now);
    expect(liveCloseAt('2026-12-07', now)).toBe(Date.parse('2026-12-11T21:00:00Z'));
    expect(endOfDayCloseAt('2026-12-14', '2026-12-18')).toBe(Date.parse('2026-12-17T21:00:00Z'));
    expect(endOfDayCloseAt('2026-12-14', '2026-12-20')).toBe(Date.parse('2026-12-18T21:00:00Z'));
  });

  const shown = async () => {
    const market = await readMarketPrices([{ market: 'OFFSHORE', symbol: 'X', tradeDate: '2026-01-05' }] as never, []);
    return closeOn(market?.stocks['X'], '2026-12-31')?.price;
  };
  const iex = async (price: number, t: string) => {
    vi.stubGlobal('fetch', async () => reply({ X: snap(price, t) }));
    await refreshAlpaca(['X']);
  };
  const twelveWeek = async (now: string, today: string) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
    vi.stubGlobal('fetch', async () => reply({ status: 'ok', values: [{ datetime: '2026-12-14', close: '100' }] }));
    await weeklyCloses('X', { apiKey: 'K', from: '2026-12-14', needUntil: today, today, adjust: 'none' });
    vi.restoreAllMocks();
  };

  it('compares the times of a Twelve Data weekly close and a trade, not their days', async () => {
    await twelveWeek('2026-12-19T03:00:00Z', '2026-12-19');
    await iex(90, '2026-12-18T14:31:00Z');
    expect(await shown()).toBe(100);
    await clearPrices();
    await twelveWeek('2026-12-18T17:30:00Z', '2026-12-19');
    await iex(110, '2026-12-18T20:59:00Z');
    expect(await shown()).toBe(110);
    await clearPrices();
    await twelveWeek('2026-12-16T17:30:00Z', '2026-12-17');
    await iex(110, '2026-12-16T20:59:00Z');
    expect(await shown()).toBe(110);
  });

  it('dates a Massive close by the day it was served for', async () => {
    await storeWeeks('X', 'none', [['2026-12-14', 100]], '2026-12-19', '2026-12-14', undefined, '2026-12-18');
    await iex(110, '2026-12-18T20:59:50Z');
    expect(await shown()).toBe(110);
    await storeWeeks('X', 'none', [['2026-12-14', 111]], '2026-12-19', undefined, undefined, '2026-12-19');
    expect(await shown()).toBe(111);
    await iex(112, '2026-12-21T14:35:00Z');
    expect(await shown()).toBe(112);
    await storeWeeks('X', 'none', [['2026-12-07', 99]], '2026-12-19', undefined, undefined, '2026-12-19');
    expect((await readSeries('X|none'))?.closeAt).toBe(Date.parse('2026-12-18T21:00:00Z'));
  });

  it('keeps the day rule for a weekly close stored without a time', async () => {
    await writeSeries({ key: 'X|none', from: '2026-12-14', fetchedOn: '2026-12-19', rows: [['2026-12-14', 100]] });
    await iex(110, '2026-12-18T20:59:00Z');
    expect(await shown()).toBe(110);
    await clearPrices();
    await writeSeries({ key: 'X|none', from: '2026-12-14', fetchedOn: '2026-12-19', rows: [['2026-12-14', 100]] });
    await iex(90, '2026-12-17T20:59:00Z');
    expect(await shown()).toBe(100);
  });

  it('names each failure and stores nothing', async () => {
    const kind = async (f: () => Promise<Response>) => {
      vi.stubGlobal('fetch', f);
      return refreshAlpaca(['NVDA']).then(() => 'none', (e: { kind?: string }) => e.kind);
    };
    expect(await kind(async () => reply({}, 401))).toBe('KEY');
    expect(await kind(async () => reply({}, 403))).toBe('KEY');
    expect(await kind(async () => reply({}, 429))).toBe('LIMIT');
    expect(await kind(async () => reply({}, 500))).toBe('BAD_RESPONSE');
    expect(await kind(async () => reply({ message: 'other' }, 400))).toBe('BAD_RESPONSE');
    expect(await kind(async () => ({ status: 200, json: () => Promise.reject(new SyntaxError('x')) }) as unknown as Response)).toBe('BAD_RESPONSE');
    expect(await kind(() => Promise.reject(new TypeError('Failed to fetch')))).toBe('NETWORK');
    expect(await readSeries('NVDA|quote')).toBeUndefined();
  });
});
