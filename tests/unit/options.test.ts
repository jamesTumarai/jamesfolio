import { describe, expect, it } from 'vitest';
import {
  formatOptionLabel,
  isOptionExpired,
  isOptionSymbol,
  OPTIONS_BUCKET,
  parseOptionSymbol,
} from '@/domain/options';
import { buildDashboard, OTHER } from '@/features/dashboard/model';
import type { Transaction } from '@/domain/types';

function makeTx(overrides: Partial<Transaction> & { id: string; symbol: string; type: 'BUY' | 'SEL'; tradeDate: string; units: string; price: number }): Transaction {
  const grossCcy = (Number(overrides.units) * overrides.price).toFixed(2);
  const fx = 34;
  const grossThb = (Number(grossCcy) * fx).toFixed(2);
  const opt = parseOptionSymbol(overrides.symbol);
  return {
    id: overrides.id,
    documentId: 'doc_1',
    dedupeKey: `dk_${overrides.id}`,
    tradeKey: `tk_${overrides.id}`,
    orderId: `ord_${overrides.id}`,
    market: 'OFFSHORE',
    instrument: opt ? 'OPTION' : 'STOCK',
    ...(opt ? { option: opt } : {}),
    tradeDate: overrides.tradeDate,
    settlementDate: overrides.tradeDate,
    type: overrides.type,
    symbol: overrides.symbol,
    units: overrides.units,
    unitPrice: String(overrides.price),
    effectivePrice: String(overrides.price),
    currency: 'USD',
    gross: { ccy: grossCcy, thb: grossThb },
    feeInclVat: { ccy: '0', thb: '0' },
    withholdingTax: { ccy: '0', thb: '0' },
    total: { ccy: grossCcy, thb: grossThb },
    impliedFx: String(fx),
    rowWarnings: [],
    source: { page: 1, y: 100 },
  };
}

describe('US Options domain & dashboard handling', () => {
  it('parses and formats standard OCC option symbols cleanly', () => {
    const info = parseOptionSymbol('SOFI250926C00029000');
    expect(info).toEqual({
      underlying: 'SOFI',
      expiry: '2025-09-26',
      right: 'C',
      strike: '29',
      occSymbol: 'SOFI250926C00029000',
    });
    expect(isOptionSymbol('SOFI250926C00029000')).toBe(true);
    expect(isOptionSymbol('VOO')).toBe(false);
    expect(formatOptionLabel('SOFI250926C00029000')).toBe('SOFI $29C 26/09/25');
    expect(formatOptionLabel('SOFI250926C00029000', true)).toBe('SOFI $29C 09/25');
    expect(formatOptionLabel('VOO')).toBe('VOO');
    expect(isOptionExpired('SOFI250926C00029000', '2025-09-25')).toBe(false);
    expect(isOptionExpired('SOFI250926C00029000', '2025-09-26')).toBe(false);
    expect(isOptionExpired('SOFI250926C00029000', '2025-09-27')).toBe(true);
  });

  it('values expired worthless open options at $0 (-100%) instead of stale buy price', () => {
    const txs = [
      makeTx({ id: '1', symbol: 'VOO', type: 'BUY', tradeDate: '2025-08-01', units: '1', price: 500 }),
      makeTx({ id: '2', symbol: 'AI250905C00018000', type: 'BUY', tradeDate: '2025-08-15', units: '1', price: 150 }),
    ];
    // After expiry (2025-09-05): expired option must have value = 0 and returnPct = -1 (-100%)
    const afterExp = buildDashboard(txs, [], { symbols: [], market: 'OFFSHORE', currency: 'USD', optionMode: 'all' }, '2025-10-01');
    const expRow = afterExp.pnl.held.find((h) => h.symbol === 'AI250905C00018000');
    expect(expRow).toBeDefined();
    expect(expRow!.value).toBe(0);
    expect(expRow!.returnPct).toBeCloseTo(-1, 5);
  });

  it('supports exclude, group, and only option modes without FIFO cross-matching', () => {
    const txs = [
      makeTx({ id: '1', symbol: 'VOO', type: 'BUY', tradeDate: '2025-08-01', units: '2', price: 500 }),
      makeTx({ id: '2', symbol: 'SOFI250926C00029000', type: 'BUY', tradeDate: '2025-08-10', units: '1', price: 100 }),
      makeTx({ id: '3', symbol: 'SOFI250926C00029000', type: 'SEL', tradeDate: '2025-08-20', units: '1', price: 160 }),
      makeTx({ id: '4', symbol: 'GLD250917C00341000', type: 'BUY', tradeDate: '2025-08-12', units: '1', price: 200 }),
    ];

    const excl = buildDashboard(txs, [], { symbols: [], market: 'OFFSHORE', currency: 'USD', optionMode: 'exclude' }, '2025-09-01');
    expect(excl.hasOptions).toBe(true);
    expect(excl.pnl.held.map((h) => h.symbol)).toEqual(['VOO']);

    const grp = buildDashboard(txs, [], { symbols: [], market: 'OFFSHORE', currency: 'USD', optionMode: 'group' }, '2025-09-01');
    expect(grp.pnl.held.map((h) => h.symbol).sort()).toEqual([OPTIONS_BUCKET, 'VOO']);
    // Timeline, ticker picker, and KPI ticker count must also fold individual options into OPTIONS (zero leak!)
    expect(grp.timeline.map((r) => r.symbol).sort()).toEqual([OPTIONS_BUCKET, 'VOO']);
    expect(grp.allSymbols).toEqual([OPTIONS_BUCKET, 'VOO']);
    expect(grp.kpis.tickers).toBe(2);
    expect(grp.dca.scores.every((s) => !isOptionSymbol(s.symbol))).toBe(true);
    expect(grp.dbi.tickers.every((s) => !isOptionSymbol(s.symbol))).toBe(true);
    // Realized gain from SOFI call ($60) stays exact even when grouped!
    const optPnl = grp.pnl.tickers.find((t) => t.symbol === OPTIONS_BUCKET);
    expect(optPnl?.realized).toBeCloseTo(60, 2);

    const only = buildDashboard(txs, [], { symbols: [], market: 'OFFSHORE', currency: 'USD', optionMode: 'only' }, '2025-09-01');
    expect(only.pnl.held.map((h) => h.symbol)).toEqual(['GLD250917C00341000']);
  });

  it('caps Sankey nodes cleanly when portfolio has 30+ tickers', () => {
    const txs = Array.from({ length: 30 }, (_, i) =>
      makeTx({
        id: `t${i}`,
        symbol: `STK${String(i).padStart(2, '0')}`,
        type: 'BUY',
        tradeDate: '2025-01-10',
        units: '1',
        price: 100 + i * 10,
      }),
    );
    const model = buildDashboard(txs, [], { symbols: [], market: 'OFFSHORE', currency: 'USD' }, '2025-10-01');
    // 15 top stocks + OTHER + SANKEY_IN + SANKEY_HELD = 18 nodes max (not 32+)
    expect(model.sankey.nodes.length).toBeLessThanOrEqual(19);
    expect(model.sankey.nodes.some((n) => n.name === OTHER)).toBe(true);
  });
});
