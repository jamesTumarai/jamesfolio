import type { StockSplit } from './stockSplits';
import type { Transaction } from './types';

export const CSV_BATCH_PREFIX = 'manual_csv_';

export const isOtherBroker = (batchOrDocumentId: string | undefined): boolean =>
  !!batchOrDocumentId?.startsWith(CSV_BATCH_PREFIX);

export const usesStatementDividends = (dividends: readonly { batchId?: string }[]): boolean =>
  dividends.every((d) => isOtherBroker(d.batchId));

export const otherBrokerSymbols = (transactions: readonly Transaction[]): ReadonlySet<string> =>
  new Set(transactions.filter((t) => isOtherBroker(t.documentId)).map((t) => t.symbol.toUpperCase()));

export const isBestDate = (split: StockSplit, all: readonly StockSplit[]): boolean =>
  split.source === 'manual' ||
  !all.some((s) => s.source === 'manual' && s.symbol === split.symbol && s.from === split.from && s.to === split.to);
