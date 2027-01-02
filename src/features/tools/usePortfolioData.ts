import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '@/db/dexie';
import { usePrefs } from '@/app/prefs';
import { runLedger, type LedgerResult, type Position } from '@/domain/lots';
import {
  isOptionExpired,
  isOptionSymbol,
  isOptionTx,
  OPTIONS_BUCKET,
  parseOptionSymbol,
  type OptionMode,
} from '@/domain/options';
import type { SourceDocument, Transaction } from '@/domain/types';
import type { Dividend, ThaiDividend } from '@/domain/tax/types';
import { loadSplitAdjustedLedgerInput } from './applySplits';
import { usesStatementDividends } from '@/domain/otherBroker';
import { closeOn, latestStatement, pickFx, type MarketSeries } from '@/features/dashboard/pnlModel';
import { readMarketPrices } from '@/features/dashboard/marketPrices';
import { latestFx as lastTradeFx, type PriceSource } from '@/domain/pnl';

export interface EnrichedPosition {
  symbol: string;
  market: Position['market'];
  currency: string;
  instrument: 'STOCK' | 'OPTION';
  expired?: boolean;
  units: number;
  avgCostCcy: number;
  costBasisCcy: number;
  costBasisTHB: number;
  priceCcy: number;
  priceSource?: PriceSource;
  priceAsOf?: string;
  priceAt?: number;
  valueCcy: number;
  valueTHB: number;
  unrealizedCcy: number;
  unrealizedTHB: number;
  unrealizedPct: number;
  weight: number;
  buyCount: number;
  firstBuy: string;
  lastBuy: string;
}

export interface OptionPortfolioSummary {
  totalContractsTraded: number;
  openContracts: number;
  expiredContracts: number;
  callCount: number;
  putCount: number;
  realizedTHB: number;
  unrealizedTHB: number;
}

export interface PortfolioSnapshot {
  loading: boolean;
  hasOptions: boolean;
  optionMode: OptionMode;
  optionSummary: OptionPortfolioSummary;
  transactions: Transaction[];
  fifo: LedgerResult;
  avg: LedgerResult;
  positions: EnrichedPosition[];
  dividends: Dividend[];
  thaiDividends: ThaiDividend[];
  statementDividends: { payDate: string; grossUSD: number; whtUSD: number; netUSD: number; fx: number }[];
  latestFx: number;
  totalValueTHB: number;
  totalCostTHB: number;
  totalRealizedTHB: number;
  totalDividendsTHB: number;
  avgMonthlyDcaTHB: number;
  dcaStreakMonths: number;
  tradeCount: number;
}

const n = (v: string | number | null | undefined) => (v == null ? 0 : Number(v) || 0);

export function dollarRate(
  statement: ReturnType<typeof latestStatement>,
  series: MarketSeries | undefined,
  positions: readonly Position[],
  transactions: readonly Transaction[],
  today: string,
): number {
  const held = positions.filter((p) => p.market === 'OFFSHORE');
  const rate = held.length > 0 ? n(pickFx(statement, series, held, today) ?? lastTradeFx(held)) : 0;
  if (rate > 0) return rate;
  const sortedTxs = [...transactions].sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
  for (const t of sortedTxs) {
    if (t.impliedFx && n(t.impliedFx) > 10) return n(t.impliedFx);
    if (t.currency === 'USD' && t.gross.thb && n(t.gross.ccy) > 0) return n(t.gross.thb) / n(t.gross.ccy);
  }
  return n(statement?.fxBot) || 34.0;
}

export function pickPrice(
  p: Pick<Position, 'market' | 'lastPrice' | 'lastTradeDate'>,
  statement: { price: number; asOf: string } | undefined,
  series: MarketSeries | undefined,
  today: string,
): { price: number; source: PriceSource; asOf: string; at?: number } {
  const own = { price: n(p.lastPrice), source: 'LAST_TRADE' as const, asOf: p.lastTradeDate };
  if (p.market !== 'OFFSHORE') return own;
  const st = statement && statement.asOf >= p.lastTradeDate ? statement : undefined;
  const close = closeOn(series, today);
  if (close && close.asOf >= p.lastTradeDate && (!st || close.asOf > st.asOf)) {
    return { ...close, source: 'MARKET', ...(series?.at ? { at: series.at } : {}) };
  }
  return st ? { ...st, source: 'STATEMENT' } : own;
}

function extractStatementDividends(docs: SourceDocument[], fallbackFx: number) {
  const statements = docs
    .filter((d) => !d.ignoredAt && !d.voidedBy && d.statement?.asOf && d.statement.dividendsToDateUSD)
    .sort((a, b) => a.statement!.asOf.localeCompare(b.statement!.asOf));

  const out: { payDate: string; grossUSD: number; whtUSD: number; netUSD: number; fx: number }[] = [];
  let prev = 0;
  for (const d of statements) {
    const cur = n(d.statement!.dividendsToDateUSD);
    const diff = cur - prev;
    if (diff > 0.005) {
      const wht = diff * 0.15;
      out.push({
        payDate: d.statement!.asOf,
        grossUSD: diff,
        whtUSD: wht,
        netUSD: diff - wht,
        fx: n(d.statement!.fxBot) || fallbackFx,
      });
    }
    prev = Math.max(prev, cur);
  }
  return out;
}

function computeDcaMetrics(txs: Transaction[]): { avgMonthlyDcaTHB: number; dcaStreakMonths: number } {
  const byMonth = new Map<string, number>();
  for (const t of txs) {
    if (t.type !== 'BUY') continue;
    const ym = t.tradeDate.slice(0, 7);
    const thb = t.total.thb ? n(t.total.thb) : t.currency === 'THB' ? n(t.total.ccy) : n(t.total.ccy) * 34;
    byMonth.set(ym, (byMonth.get(ym) ?? 0) + thb);
  }
  if (byMonth.size === 0) return { avgMonthlyDcaTHB: 0, dcaStreakMonths: 0 };
  const months = [...byMonth.keys()].sort();
  const total = [...byMonth.values()].reduce((a, b) => a + b, 0);
  const avgMonthlyDcaTHB = total / byMonth.size;

  let streak = 1;
  let maxStreak = 1;
  for (let i = 1; i < months.length; i++) {
    const [py, pm] = months[i - 1]!.split('-').map(Number) as [number, number];
    const [cy, cm] = months[i]!.split('-').map(Number) as [number, number];
    if ((cy - py) * 12 + (cm - pm) === 1) {
      streak += 1;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 1;
    }
  }
  return { avgMonthlyDcaTHB, dcaStreakMonths: maxStreak };
}

export function usePortfolioData(): PortfolioSnapshot {
  const optionMode = usePrefs((s) => s.optionMode);
  const raw = useLiveQuery(async () => {
    const db = getDb();
    const [transactions, documents, dividends, thaiDividends] = await Promise.all([
      db.transactions.toArray(),
      db.documents.toArray(),
      db.dividends.toArray(),
      db.thaiDividends.toArray(),
    ]);
    const activeTx = transactions.filter((t) => !t.excludedReason);
    const adjusted = await loadSplitAdjustedLedgerInput(db, activeTx, documents);
    return {
      transactions: adjusted.transactions,
      splits: adjusted.splits,
      market: await readMarketPrices(adjusted.transactions, documents),
      documents,
      dividends,
      thaiDividends,
    };
  }, []);

  return useMemo(() => {
    const emptyOpt: OptionPortfolioSummary = {
      totalContractsTraded: 0,
      openContracts: 0,
      expiredContracts: 0,
      callCount: 0,
      putCount: 0,
      realizedTHB: 0,
      unrealizedTHB: 0,
    };

    if (!raw) {
      const emptyLedger: LedgerResult = {
        method: 'FIFO',
        lots: [],
        matches: [],
        positions: [],
        unmatched: [],
        warnings: [],
        dust: [],
      };
      return {
        loading: true,
        hasOptions: false,
        optionMode,
        optionSummary: emptyOpt,
        transactions: [],
        fifo: emptyLedger,
        avg: { ...emptyLedger, method: 'AVERAGE' },
        positions: [],
        dividends: [],
        thaiDividends: [],
        statementDividends: [],
        latestFx: 34.0,
        totalValueTHB: 0,
        totalCostTHB: 0,
        totalRealizedTHB: 0,
        totalDividendsTHB: 0,
        avgMonthlyDcaTHB: 0,
        dcaStreakMonths: 0,
        tradeCount: 0,
      };
    }

    const today = new Date().toISOString().slice(0, 10);
    const hasOptions = raw.transactions.some((t) => isOptionTx(t));

    // Compute option-specific diagnostics across all transactions
    const filteredTxs =
      optionMode === 'exclude'
        ? raw.transactions.filter((t) => !isOptionTx(t))
        : optionMode === 'only'
          ? raw.transactions.filter((t) => isOptionTx(t))
          : raw.transactions;

    const fifo = runLedger({ transactions: filteredTxs, method: 'FIFO', splits: raw.splits });
    const avg = runLedger({ transactions: filteredTxs, method: 'AVERAGE', splits: raw.splits });
    const statement = latestStatement(raw.documents, today);
    const stmtPrices = new Map(
      (statement?.holdings ?? []).flatMap((h) =>
        n(h.priceUSD) > 0 ? [[h.symbol, { price: n(h.priceUSD), asOf: statement!.asOf }] as const] : [],
      ),
    );

    const latestFx = dollarRate(statement, raw.market?.fx, fifo.positions, raw.transactions, today);

    // Build individual positions with exact expired-option $0 valuation
    let expiredContracts = 0;
    let openOptionContracts = 0;
    let optUnrealTHB = 0;
    const preliminary: EnrichedPosition[] = [];

    for (const p of fifo.positions) {
      const units = n(p.units);
      const costBasisCcy = n(p.costBasisCcy);
      const costBasisTHB = n(p.costBasisTHB);
      const avgCostCcy = n(p.avgCostCcy);
      const isOpt = p.instrument === 'OPTION' || isOptionSymbol(p.symbol);
      const expired = isOpt && isOptionExpired(p.symbol, today);
      const picked = pickPrice(p, stmtPrices.get(p.symbol), raw.market?.stocks[p.symbol], today);
      const priceCcy = expired ? 0 : picked.price;
      const valueCcy = units * priceCcy;
      const fx = p.currency === 'THB' ? 1 : latestFx;
      const valueTHB = valueCcy * fx;
      const unrealizedCcy = valueCcy - costBasisCcy;
      const unrealizedTHB = valueTHB - costBasisTHB;
      const unrealizedPct = costBasisCcy > 0 ? (unrealizedCcy / costBasisCcy) * 100 : 0;

      if (isOpt) {
        if (expired) expiredContracts++;
        else openOptionContracts++;
        optUnrealTHB += unrealizedTHB;
      }

      preliminary.push({
        symbol: p.symbol,
        market: p.market,
        currency: p.currency,
        instrument: isOpt ? 'OPTION' : 'STOCK',
        expired,
        units,
        avgCostCcy,
        costBasisCcy,
        costBasisTHB,
        priceCcy,
        ...(expired ? {} : { priceSource: picked.source, priceAsOf: picked.asOf, priceAt: picked.at }),
        valueCcy,
        valueTHB,
        unrealizedCcy,
        unrealizedTHB,
        unrealizedPct,
        weight: 0,
        buyCount: p.buyCount,
        firstBuy: p.firstBuy,
        lastBuy: p.lastBuy,
      });
    }

    // Fold options into single OPTIONS bucket when optionMode === 'group'
    let merged: EnrichedPosition[] = preliminary;
    if (optionMode === 'group') {
      const stocks: EnrichedPosition[] = [];
      const opts: EnrichedPosition[] = [];
      for (const p of preliminary) {
        if (p.instrument === 'OPTION') opts.push(p);
        else stocks.push(p);
      }
      if (opts.length > 0) {
        const units = opts.reduce((s, o) => s + o.units, 0);
        const costBasisCcy = opts.reduce((s, o) => s + o.costBasisCcy, 0);
        const costBasisTHB = opts.reduce((s, o) => s + o.costBasisTHB, 0);
        const valueCcy = opts.reduce((s, o) => s + o.valueCcy, 0);
        const valueTHB = opts.reduce((s, o) => s + o.valueTHB, 0);
        const unrealizedCcy = valueCcy - costBasisCcy;
        const unrealizedTHB = valueTHB - costBasisTHB;
        stocks.push({
          symbol: OPTIONS_BUCKET,
          market: 'OFFSHORE',
          currency: 'USD',
          instrument: 'OPTION',
          expired: opts.every((o) => o.expired),
          units,
          avgCostCcy: units > 0 ? costBasisCcy / units : 0,
          costBasisCcy,
          costBasisTHB,
          priceCcy: units > 0 ? valueCcy / units : 0,
          valueCcy,
          valueTHB,
          unrealizedCcy,
          unrealizedTHB,
          unrealizedPct: costBasisCcy > 0 ? (unrealizedCcy / costBasisCcy) * 100 : 0,
          weight: 0,
          buyCount: opts.reduce((s, o) => s + o.buyCount, 0),
          firstBuy: opts.map((o) => o.firstBuy).sort()[0] ?? '',
          lastBuy: opts.map((o) => o.lastBuy).sort().at(-1) ?? '',
        });
      }
      merged = stocks;
    }

    const totalValueTHB = merged.reduce((s, p) => s + p.valueTHB, 0);
    const totalCostTHB = merged.reduce((s, p) => s + p.costBasisTHB, 0);
    const positions = merged
      .map((p) => ({ ...p, weight: totalValueTHB > 0 ? (p.valueTHB / totalValueTHB) * 100 : 0 }))
      .sort((a, b) => b.valueTHB - a.valueTHB || b.costBasisTHB - a.costBasisTHB);

    const totalRealizedTHB = fifo.matches.reduce((s, m) => s + n(m.gainTHB), 0);
    const optMatchesTHB = fifo.matches
      .filter((m) => isOptionSymbol(m.symbol))
      .reduce((s, m) => s + n(m.gainTHB), 0);
    const optSymbols = new Set(raw.transactions.filter((t) => isOptionTx(t)).map((t) => t.symbol));
    let callCount = 0;
    let putCount = 0;
    for (const s of optSymbols) {
      const info = parseOptionSymbol(s);
      if (info?.right === 'C') callCount++;
      else if (info?.right === 'P') putCount++;
    }

    const statementDividends = extractStatementDividends(raw.documents, latestFx);
    const manualDivTHB = raw.dividends.reduce((s, d) => s + n(d.netUSD) * (n(d.fxAtPay) || latestFx), 0);
    const stmtDivTHB =
      usesStatementDividends(raw.dividends) ? statementDividends.reduce((s, d) => s + d.netUSD * d.fx, 0) : 0;
    const thaiDivTHB = raw.thaiDividends.reduce((s, d) => s + (n(d.grossTHB) - n(d.whtTHB)), 0);
    const totalDividendsTHB = manualDivTHB + stmtDivTHB + thaiDivTHB;

    const { avgMonthlyDcaTHB, dcaStreakMonths } = computeDcaMetrics(filteredTxs);

    return {
      loading: false,
      hasOptions,
      optionMode,
      optionSummary: {
        totalContractsTraded: optSymbols.size,
        openContracts: openOptionContracts,
        expiredContracts,
        callCount,
        putCount,
        realizedTHB: optMatchesTHB,
        unrealizedTHB: optUnrealTHB,
      },
      transactions: filteredTxs,
      fifo,
      avg,
      positions,
      dividends: raw.dividends,
      thaiDividends: raw.thaiDividends,
      statementDividends,
      latestFx,
      totalValueTHB,
      totalCostTHB,
      totalRealizedTHB,
      totalDividendsTHB,
      avgMonthlyDcaTHB,
      dcaStreakMonths,
      tradeCount: filteredTxs.length,
    };
  }, [raw, optionMode]);
}
