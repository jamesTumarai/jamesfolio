import { describe, expect, it } from 'vitest';
import { runLedger } from '@/domain/lots';
import { buildManualTransaction } from '@/features/tools/csvImport';
import { mergeLedgerSplits } from '@/features/tools/applySplits';

describe('stock split handling (applySplits + runLedger)', () => {
  it('conserves total cost and multiplies shares on a 10:1 forward split', () => {
    const buy = buildManualTransaction(
      {
        tradeDate: '2024-05-01',
        symbol: 'NVDA',
        type: 'BUY',
        market: 'OFFSHORE',
        units: 2,
        unitPrice: 1000,
        fee: 0,
        currency: 'USD',
        fx: 35,
      },
      'd1',
      0,
    );
    const splits = mergeLedgerSplits([], [{ id: 'NVDA|2024-06-10', symbol: 'NVDA', date: '2024-06-10', from: 1, to: 10, source: 'manual' }]);
    const res = runLedger({ transactions: [buy], method: 'FIFO', splits });
    const pos = res.positions[0]!;
    expect(Number(pos.units)).toBeCloseTo(20, 6);
    expect(Number(pos.costBasisCcy)).toBeCloseTo(2000, 2);
    expect(Number(pos.avgCostCcy)).toBeCloseTo(100, 2);
  });

  it('deduplicates identical splits detected from statement and manual entries', () => {
    const detected = [{ market: 'OFFSHORE' as const, symbol: 'NVDA', date: '2024-06-30', ratio: '10' }];
    const manual = [{ id: 'NVDA|2024-06-10', symbol: 'NVDA', date: '2024-06-10', from: 1, to: 10, source: 'manual' as const }];
    const merged = mergeLedgerSplits(detected, manual);
    expect(merged).toHaveLength(1);
  });

  it('handles a 10:1 reverse split accurately without corrupting cost basis', () => {
    const buy = buildManualTransaction(
      {
        tradeDate: '2025-01-10',
        symbol: 'XYZ',
        type: 'BUY',
        market: 'OFFSHORE',
        units: 100,
        unitPrice: 2,
        fee: 0,
        currency: 'USD',
        fx: 34,
      },
      'd1',
      0,
    );
    const splits = mergeLedgerSplits([], [{ id: 'XYZ|2025-03-01', symbol: 'XYZ', date: '2025-03-01', from: 10, to: 1, source: 'manual' }]);
    const res = runLedger({ transactions: [buy], method: 'FIFO', splits });
    const pos = res.positions[0]!;
    expect(Number(pos.units)).toBeCloseTo(10, 6);
    expect(Number(pos.costBasisCcy)).toBeCloseTo(200, 2);
    expect(Number(pos.avgCostCcy)).toBeCloseTo(20, 2);
  });

  it('computes +$100 (+20%) profit — NOT a loss — when buying at $500, splitting 10x, and selling at $60', () => {
    const buy = buildManualTransaction(
      {
        tradeDate: '2024-05-01',
        symbol: 'DEMO',
        type: 'BUY',
        market: 'OFFSHORE',
        units: 1,
        unitPrice: 500,
        fee: 0,
        currency: 'USD',
        fx: 35,
      },
      'd1',
      0,
    );
    const sell = buildManualTransaction(
      {
        tradeDate: '2024-07-01',
        symbol: 'DEMO',
        type: 'SEL',
        market: 'OFFSHORE',
        units: 10,
        unitPrice: 60,
        fee: 0,
        currency: 'USD',
        fx: 35,
      },
      'd2',
      1,
    );
    const splits = mergeLedgerSplits([], [{ id: 'DEMO|2024-06-10', symbol: 'DEMO', date: '2024-06-10', from: 1, to: 10, source: 'manual' }]);
    const res = runLedger({ transactions: [buy, sell], method: 'FIFO', splits });
    expect(res.positions).toHaveLength(0);
    expect(res.unmatched).toHaveLength(0);
    expect(res.matches).toHaveLength(1);
    expect(Number(res.matches[0]!.costCcy)).toBeCloseTo(500, 2);
    expect(Number(res.matches[0]!.proceedsCcy)).toBeCloseTo(600, 2);
    expect(Number(res.matches[0]!.gainCcy)).toBeCloseTo(100, 2);
  });
});
