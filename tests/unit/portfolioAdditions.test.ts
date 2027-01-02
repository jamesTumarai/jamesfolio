import { describe, expect, it } from 'vitest';
import { outcomeAt, summarizePut } from '@/domain/insurance';
import { adjustForCorporateActions } from '@/domain/corporateActions';
import { otherBrokerSymbols, usesStatementDividends } from '@/domain/otherBroker';
import { runLedger } from '@/domain/lots';
import { buildTaxModel } from '@/domain/tax/model';
import { DEFAULT_TAX_SETTINGS } from '@/domain/tax/types';
import { mergeLedgerSplits } from '@/features/tools/applySplits';
import { dividendsFromStatements } from '@/domain/tax/statementDividends';
import { withQuote } from '@/features/dashboard/marketPrices';
import { closeOn, pickFx } from '@/features/dashboard/pnlModel';
import { parseQuote } from '@/features/experimental/latestQuote';
import { PriceError } from '@/features/experimental/twelveData';
import {
  buildManualTransaction,
  dropAlreadyImported,
  guessCsvMapping,
  mapCsvRowsToDrafts,
  parseCsv,
  tradeRowKey,
} from '@/features/tools/csvImport';
import { dollarRate, pickPrice } from '@/features/tools/usePortfolioData';

const HEADER = 'date,symbol,type,units,price,fee,currency,fx,note';
const draftsOf = (...lines: string[]) => {
  const t = parseCsv([HEADER, ...lines].join('\n'));
  return mapCsvRowsToDrafts(t.rows, guessCsvMapping(t.headers), 34);
};
const trade = (date: string, symbol: string, units: number, documentId: string) =>
  buildManualTransaction(
    { tradeDate: date, symbol, type: 'BUY', market: 'OFFSHORE', units, unitPrice: 10, fee: 0, currency: 'USD', fx: 34 },
    documentId,
    0,
  );

describe('latest price', () => {
  const body = { symbol: 'AAPL', datetime: '2026-12-28', close: '344.26', timestamp: 1798468200, last_quote_at: 1798481340 };

  it('dates a quote by its session and keeps the minute it was quoted', () => {
    expect(parseQuote(body)).toEqual({ day: '2026-12-28', price: 344.26, at: 1798481340000 });
  });

  it('turns provider errors and zero prices into errors', () => {
    const kind = (b: unknown) => {
      try {
        parseQuote(b);
      } catch (e) {
        return e instanceof PriceError ? e.kind : 'other';
      }
      return 'none';
    };
    expect(kind({ status: 'error', code: 401, message: 'x' })).toBe('KEY');
    expect(kind({ status: 'error', code: 404, message: 'x' })).toBe('NOT_FOUND');
    expect(kind({ ...body, close: '0' })).toBe('BAD_RESPONSE');
    expect(kind({ hello: 1 })).toBe('BAD_RESPONSE');
  });

  it('replaces only the running week and is ignored once a newer weekly close exists', () => {
    const weekly = { rows: [['2026-12-14', 130], ['2026-12-21', 141]] as [string, number][], fetchedOn: '2026-12-26' };
    const quote = { key: 'NVDA|quote', from: '2026-12-28', fetchedOn: '2026-12-28', rows: [['2026-12-28', 140.18]] as [string, number][], at: 5 };
    const merged = withQuote(weekly, quote)!;
    expect(merged.rows.map((r) => r[1])).toEqual([130, 141, 140.18]);
    expect(closeOn(merged, '2026-12-29')).toEqual({ price: 140.18, asOf: '2026-12-28' });
    const newer = { rows: [['2026-12-28', 150]] as [string, number][], fetchedOn: '2026-12-31' };
    expect(withQuote(newer, quote)).toBe(newer);
    expect(withQuote(undefined, quote)?.rows).toEqual([['2026-12-28', 140.18]]);
    expect(withQuote(weekly, undefined)).toBe(weekly);
  });

  it('uses the newest of quote, statement and own trade', () => {
    const pos = { market: 'OFFSHORE' as const, lastPrice: '135', lastTradeDate: '2026-12-18' };
    const november = { price: 152.55, asOf: '2026-11-30' };
    const series = { rows: [['2026-12-28', 140.18]] as [string, number][], fetchedOn: '2026-12-28', at: 7 };
    expect(pickPrice(pos, november, series, '2026-12-28')).toEqual({ price: 140.18, source: 'MARKET', asOf: '2026-12-28', at: 7 });
    expect(pickPrice(pos, november, undefined, '2026-12-28')).toMatchObject({ price: 135, source: 'LAST_TRADE', asOf: '2026-12-18' });
    const december = { price: 139, asOf: '2026-12-31' };
    expect(pickPrice(pos, december, series, '2027-01-02')).toMatchObject({ price: 139, source: 'STATEMENT' });
    expect(pickPrice({ ...pos, market: 'TH' }, november, series, '2026-12-28')).toMatchObject({ source: 'LAST_TRADE' });
  });
});

describe('put insurance', () => {
  const plan = { shares: 210.5, strike: 90, premium: 4, contracts: 2 };

  it('gives cost, cover and break-even', () => {
    const s = summarizePut(plan);
    expect(s.cost).toBeCloseTo(800, 9);
    expect(s.coveredShares).toBe(200);
    expect(s.uncoveredShares).toBeCloseTo(10.5, 9);
    expect(s.extraShares).toBe(0);
    expect(s.breakEven).toBeCloseTo(86, 9);
    expect(summarizePut({ ...plan, contracts: 3 }).extraShares).toBeCloseTo(89.5, 9);
  });

  it('gives the expiry value above, at and below the strike', () => {
    expect(outcomeAt(plan, 150).difference).toBeCloseTo(-800, 9);
    expect(outcomeAt(plan, 90).difference).toBeCloseTo(-800, 9);
    expect(outcomeAt(plan, 86).difference).toBeCloseTo(0, 9);
    const o = outcomeAt(plan, 80);
    expect(o.stock).toBeCloseTo(16840, 6);
    expect(o.put).toBeCloseTo(2000, 9);
    expect(o.withPut).toBeCloseTo(18040, 6);
  });
});

describe('another broker by CSV', () => {
  it('stores an option per contract, as Dime notes do, and reads dividends', () => {
    const r = draftsOf('2026-11-30,MSFT270115P00300000,BUY,1,4.20,0.50,USD,33.5,', '2026-12-31,MSFT,DIV,2,0.98,0.29,USD,34,');
    const tx = buildManualTransaction(r.drafts[0]!, 'manual_csv_1', 0);
    expect(tx).toMatchObject({ instrument: 'OPTION', units: '1', unitPrice: '420', option: { underlying: 'MSFT', right: 'P', strike: '300', expiry: '2027-01-15' } });
    expect(tx.total.ccy).toBe('420.50');
    expect(r.dividends).toEqual([{ symbol: 'MSFT', payDate: '2026-12-31', grossUSD: '1.96', whtUSD: '0.29', fxAtPay: '34', note: undefined }]);
    expect(r.skipped).toBe(0);
  });

  it('skips dividend rows it cannot store', () => {
    expect(draftsOf('2026-12-31,PTT,DIV,100,1,10,THB,,', '2026-12-31,MSFT,DIV,1,1,2,USD,34,')).toMatchObject({ dividends: [], skipped: 2 });
  });

  it('skips rows imported before but keeps two equal fills of one day', () => {
    const a = trade('2026-12-01', 'MSFT', 1, 'manual_csv_1');
    expect(dropAlreadyImported([a, a], [a], tradeRowKey)).toHaveLength(1);
    expect(dropAlreadyImported([a, a], [], tradeRowKey)).toHaveLength(2);
    expect(dropAlreadyImported([a, a], [a, a], tradeRowKey)).toHaveLength(0);
  });

  it('does not let the other broker look like a split or rename on the Dime statement', () => {
    const statements = [{ asOf: '2026-11-30', holdings: [{ symbol: 'NVDA', shares: '10' }, { symbol: 'AMD', shares: '4' }] }];
    const dime = [trade('2026-11-02', 'NVDA', 10, 'dime'), trade('2026-11-02', 'AMD', 4, 'dime')];
    const webull = [trade('2026-11-03', 'NVDA', 10, 'manual_csv_1'), trade('2026-11-03', 'ORCL', 12, 'manual_csv_1')];
    const r = adjustForCorporateActions(statements as never, [...dime, ...webull]);
    expect(r.splits).toEqual([]);
    expect(r.actions).toEqual([]);
    expect(r.check.findings).toEqual([]);
    expect(r.transactions).toHaveLength(4);
    const counted = webull.map((t) => ({ ...t, documentId: 'dime' }));
    expect(adjustForCorporateActions(statements as never, [...dime, ...counted]).splits).toHaveLength(1);
  });

  it('keeps the Dime statement dividends when the other broker has its own', () => {
    const webull = { id: 'w', symbol: 'MSFT', payDate: '2026-11-15', grossUSD: '5', whtUSD: '0', whtRate: '0', netUSD: '5', batchId: 'manual_csv_1' };
    const points = [{ asOf: '2026-11-30', dividendsToDateUSD: '8', documentId: 'd' }];
    expect(dividendsFromStatements(points as never, [webull]).estimates[0]?.grossUSD).toBe('8.00');
    expect(dividendsFromStatements(points as never, [{ ...webull, batchId: undefined }]).estimates[0]?.grossUSD).toBe('3.00');
    expect(usesStatementDividends([])).toBe(true);
    expect(usesStatementDividends([webull])).toBe(true);
    expect(usesStatementDividends([webull, {}])).toBe(false);
  });
});

describe('audit round 1', () => {
  it('uses the entered split date when the other broker traded between it and the statement', () => {
    const dime = { ...trade('2024-06-03', 'NVDA', 10, 'dime'), id: 'a' };
    const webull = { ...trade('2024-06-17', 'NVDA', 5, 'manual_csv_1'), id: 'b' };
    const detected = [{ market: 'OFFSHORE' as const, symbol: 'NVDA', date: '2024-06-30', ratio: '10' }];
    const entered = [{ id: 's', symbol: 'NVDA', date: '2024-06-10', from: 1, to: 10, source: 'manual' as const }];
    const units = (txs: (typeof dime)[]) =>
      Number(
        runLedger({
          transactions: txs,
          method: 'FIFO',
          splits: mergeLedgerSplits(detected, entered, otherBrokerSymbols(txs)),
        }).positions[0]!.units,
      );
    expect(units([dime, webull])).toBeCloseTo(105, 9);
    expect(units([dime])).toBeCloseTo(100, 9);
    expect(mergeLedgerSplits(detected, entered, otherBrokerSymbols([dime]))[0]!.date).toBe('2024-06-30');
    const fetched = { ...entered[0]!, id: 'f', date: '2024-06-20', source: 'massive' as const };
    for (const all of [[...entered, fetched], [fetched, ...entered]]) {
      expect(mergeLedgerSplits(detected, all, otherBrokerSymbols([webull]))).toMatchObject([{ date: '2024-06-10' }]);
    }
  });

  it('uses the newest exchange rate, whichever source it comes from', () => {
    const statement = { asOf: '2026-12-31', holdings: [], fxBot: '30' };
    const positions = [{ lastTradeDate: '2026-12-01' }];
    const quote = { rows: [['2026-12-28', 31]] as [string, number][], fetchedOn: '2026-12-28' };
    const fx = (s: unknown, m: typeof quote | undefined, p = positions) => pickFx(s as never, m, p as never, '2027-01-02');
    expect(fx(statement, quote)).toBe('30');
    expect(fx({ ...statement, asOf: '2026-11-30' }, quote)).toBe('31');
    expect(fx(null, quote)).toBe('31');
    expect(fx({ ...statement, asOf: '2026-11-30' }, undefined)).toBeUndefined();
    expect(fx(null, quote, [{ lastTradeDate: '2026-12-30' }])).toBeUndefined();
  });
});

describe('tax with another broker', () => {
  const t = (date: string, symbol: string, type: 'BUY' | 'SEL', units: number, unitPrice: number, fx: number, doc: string) => ({
    ...buildManualTransaction(
      { tradeDate: date, symbol, type, market: 'OFFSHORE', units, unitPrice, fee: 0, currency: 'USD', fx },
      doc,
      0,
    ),
    id: `${date}|${symbol}|${type}|${doc}`,
  });
  const home = (id: string, date: string, usd: number) => ({
    id,
    date,
    kind: 'USD_TO_THB',
    amountUSD: String(usd),
    amountTHB: String(usd * 32),
    fx: '32',
    isRemittanceToThailand: true,
    source: 'MANUAL',
  });
  const run = (extra: ReturnType<typeof t>[], movements: ReturnType<typeof home>[]) => {
    const row = { date: '2026-11-10', kind: 'TRANSFER_OUT', channel: 'KKAPI', amount: '-32000.00', balance: '1.00', page: 1 };
    const point = (asOf: string, cashUSD: string) => ({
      asOf,
      cashUSD,
      documentId: asOf,
      dividendsToDateUSD: '0',
      dividendsToDateTHB: '0',
    });
    const m = buildTaxModel({
      settings: { ...DEFAULT_TAX_SETTINGS },
      movements,
      taxYears: [],
      today: '2026-12-29',
      draftTwoYear: false,
      transactions: [
        t('2026-11-11', 'NVDA', 'BUY', 5, 200, 32, 'dime'),
        t('2026-11-20', 'NVDA', 'SEL', 5, 300, 32, 'dime'),
        ...extra,
      ],
      dividends: [],
      statements: [point('2026-10-30', '0'), point('2026-11-30', '1500')],
      depositStatements: [
        {
          documentId: 'kkp',
          deposit: {
            product: 'SAVE',
            accountNoMasked: 'x',
            from: '2026-11-01',
            to: '2026-11-30',
            openingBalance: '0',
            closingBalance: '0',
            rows: [row],
          },
        },
      ],
    } as never);
    const year = m.years.find((y) => y.year === 2026)!.foreign!;
    return { gain: Number(year.gainTHB), shortfall: Number(year.shortfallUSD), principal: Number(m.principal.totalUSD), topUp: Number(m.depositMovements[0]!.amountUSD) };
  };
  const h1 = home('h1', '2026-12-01', 1200);
  const h2 = home('h2', '2026-12-05', 500);
  const W = 'manual_csv_1';

  it('does not let the other broker set the rate of a Dime top-up', () => {
    expect(run([], [h1])).toMatchObject({ gain: 6400, topUp: 1000 });
    expect(run([t('2026-11-10', 'MSFT', 'BUY', 1, 400, 34, W)], [h1]).topUp).toBe(1000);
  });

  it('counts a deposit entered for the other broker as principal, and its gain as gain', () => {
    const round = [t('2026-11-12', 'MSFT', 'BUY', 1, 400, 32, W), t('2026-11-25', 'MSFT', 'SEL', 1, 500, 32, W)];
    const deposit = { ...home('d', '2026-11-12', 400), kind: 'DEPOSIT_USD', isRemittanceToThailand: false };
    expect(run(round, [deposit, h1, h2])).toEqual({ gain: 9600, shortfall: 0, principal: 1400, topUp: 1000 });
  });
});

describe('dollar rate of the holdings page', () => {
  const buy = (date: string, symbol: string, fx: number, type: 'BUY' | 'SEL' = 'BUY') => {
    const th = symbol === 'PTT';
    return {
      ...buildManualTransaction(
        { tradeDate: date, symbol, type, market: th ? 'TH' : 'OFFSHORE', units: 10, unitPrice: 30, fee: 0, currency: th ? 'THB' : 'USD', fx },
        'dime',
        0,
      ),
      id: `${date}|${symbol}|${type}`,
    };
  };
  const quote = { rows: [['2026-12-28', 31]] as [string, number][], fetchedOn: '2026-12-28' };
  const rate = (transactions: ReturnType<typeof buy>[], series?: typeof quote, statement: unknown = null) =>
    dollarRate(
      statement as never,
      series,
      runLedger({ transactions, method: 'FIFO', splits: [] }).positions,
      transactions,
      '2026-12-29',
    );
  const nvda = buy('2026-12-01', 'NVDA', 33);
  const thai = buy('2026-12-29', 'PTT', 1);

  it('ignores Thai trades, whose rate is 1', () => {
    expect(rate([nvda, thai], quote)).toBe(31);
    expect(rate([nvda, thai])).toBe(33);
    expect(rate([thai])).toBe(34);
  });

  it('uses the newest trade when everything was sold, not an old statement', () => {
    const june = { asOf: '2026-06-30', holdings: [], fxBot: '35' };
    expect(rate([nvda, buy('2026-12-20', 'NVDA', 32.5, 'SEL')], undefined, june)).toBe(32.5);
  });
});
