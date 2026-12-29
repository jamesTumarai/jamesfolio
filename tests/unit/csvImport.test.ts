import { describe, expect, it } from 'vitest';
import {
  buildManualTransaction,
  CSV_TEMPLATE,
  guessCsvMapping,
  mapCsvRowsToDrafts,
  parseCsv,
} from '@/features/tools/csvImport';

describe('csvImport', () => {
  it('parses RFC-4180 CSV with BOM, CRLF, and quoted commas', () => {
    const raw = '\uFEFFdate,symbol,type,units,price,note\r\n2026-01-15,VOO,BUY,1.5,540.25,"DCA, monthly"\r\n';
    const table = parseCsv(raw);
    expect(table.headers).toEqual(['date', 'symbol', 'type', 'units', 'price', 'note']);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.[5]).toBe('DCA, monthly');
  });

  it('auto-detects standard template columns and maps all template rows', () => {
    const table = parseCsv(CSV_TEMPLATE);
    const mapping = guessCsvMapping(table.headers);
    expect(mapping.date).toBe(0);
    expect(mapping.symbol).toBe(1);
    expect(mapping.type).toBe(2);
    expect(mapping.units).toBe(3);
    expect(mapping.price).toBe(4);

    const { drafts, dividends, skipped } = mapCsvRowsToDrafts(table.rows, mapping, 34);
    expect(skipped).toBe(0);
    expect(drafts).toHaveLength(4);
    expect(dividends).toHaveLength(1);
    expect(drafts[0]?.symbol).toBe('VOO');
    expect(drafts[2]?.type).toBe('SEL');
  });

  it('handles Buddhist Era dates and Thai side labels', () => {
    const raw = 'วันที่,หลักทรัพย์,ประเภท,จำนวน,ราคา,สกุลเงิน\n15/01/2569,ptt,ซื้อ,100,34.50,THB\n';
    const table = parseCsv(raw);
    const mapping = guessCsvMapping(table.headers);
    const { drafts, skipped } = mapCsvRowsToDrafts(table.rows, mapping);
    expect(skipped).toBe(0);
    expect(drafts[0]).toMatchObject({
      tradeDate: '2026-01-15',
      symbol: 'PTT',
      type: 'BUY',
      market: 'TH',
      currency: 'THB',
      units: 100,
      unitPrice: 34.5,
    });
  });

  it('builds valid BUY and SEL manual transactions with accurate totals', () => {
    const buy = buildManualTransaction(
      {
        tradeDate: '2026-02-01',
        symbol: 'nvda',
        type: 'BUY',
        market: 'OFFSHORE',
        units: 2,
        unitPrice: 120,
        fee: 1,
        currency: 'USD',
        fx: 35,
      },
      'doc_1',
      0,
    );
    expect(buy.symbol).toBe('NVDA');
    expect(buy.gross.ccy).toBe('240.00');
    expect(buy.total.ccy).toBe('241.00');
    expect(buy.total.thb).toBe('8435.00');
    expect(buy.manualOverride).toBe(true);

    const sell = buildManualTransaction(
      {
        tradeDate: '2026-03-01',
        symbol: 'NVDA',
        type: 'SEL',
        market: 'OFFSHORE',
        units: 2,
        unitPrice: 150,
        fee: 2,
        currency: 'USD',
        fx: 35,
      },
      'doc_1',
      1,
    );
    expect(sell.total.ccy).toBe('298.00');
    expect(sell.total.thb).toBe('10430.00');
  });
});
