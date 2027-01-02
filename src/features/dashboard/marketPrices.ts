import type { SourceDocument, Transaction } from '@/domain/types';
import { mondayOf } from '@/domain/performance';
import { exchangeParam, quoteKey, seriesKey } from '@/features/experimental/priceKey';
import { readSeriesMany, type PriceSeriesRow } from '@/features/experimental/priceStore';
import { closeOn, type MarketPrices, type MarketSeries } from './pnlModel';

const FX_SYMBOL = 'USD/THB';

const usable = (r: PriceSeriesRow | undefined): MarketSeries | undefined =>
  r && !r.missing && r.rows.length > 0 ? { rows: r.rows, fetchedOn: r.fetchedOn, ...(r.closeAt ? { closeAt: r.closeAt } : {}) } : undefined;

export function withQuote(series: MarketSeries | undefined, quote: PriceSeriesRow | undefined): MarketSeries | undefined {
  const last = quote?.rows.at(-1);
  if (!last) return series;
  const [day, price] = last;
  const weekly = closeOn(series, '9999-12-31');
  const closeAt = series?.closeAt;
  if (weekly && (closeAt && quote?.at ? closeAt >= quote.at : weekly.asOf > day)) return series;
  const monday = mondayOf(day);
  return {
    rows: [...(series?.rows ?? []).filter(([d]) => d < monday), [monday, price]],
    fetchedOn: day,
    ...(quote?.at ? { at: quote.at } : {}),
  };
}

export function exchangesOf(transactions: readonly Transaction[]): Map<string, string> {
  const newest = new Map<string, { date: string; ex: string }>();
  for (const t of transactions) {
    if (t.market !== 'OFFSHORE' || !t.symbol) continue;
    const ex = exchangeParam(t.exchangeMic);
    if (ex && t.tradeDate >= (newest.get(t.symbol)?.date ?? '')) newest.set(t.symbol, { date: t.tradeDate, ex });
  }
  return new Map([...newest].map(([s, v]) => [s, v.ex]));
}

export async function readMarketPrices(
  transactions: readonly Transaction[],
  docs: readonly SourceDocument[],
): Promise<MarketPrices | undefined> {
  const symbols = new Set<string>();
  for (const t of transactions) if (t.market === 'OFFSHORE' && t.symbol) symbols.add(t.symbol);
  for (const d of docs) for (const h of d.statement?.holdings ?? []) symbols.add(h.symbol);
  if (symbols.size === 0) return undefined;
  const exchange = exchangesOf(transactions);
  const list = [...symbols, FX_SYMBOL];
  const rows = await readSeriesMany([
    ...list.map((s) => seriesKey(s, 'none', exchange.get(s))),
    ...list.map((s) => seriesKey(s, 'none')),
    ...list.map(quoteKey),
  ]);
  const n = list.length;
  const seriesAt = (i: number) => withQuote(usable(rows[i]) ?? usable(rows[n + i]), rows[2 * n + i]);
  const stocks: Record<string, MarketSeries> = {};
  list.slice(0, -1).forEach((s, i) => {
    const m = seriesAt(i);
    if (m) stocks[s] = m;
  });
  if (Object.keys(stocks).length === 0) return undefined;
  const fx = seriesAt(n - 1);
  return fx ? { stocks, fx } : { stocks };
}
