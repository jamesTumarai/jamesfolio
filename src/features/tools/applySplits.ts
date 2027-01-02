import Decimal from 'decimal.js';
import type { EmidDB } from '@/db/dexie';
import type { SourceDocument, Transaction } from '@/domain/types';
import type { Split } from '@/domain/lots';
import { adjustForCorporateActions } from '@/domain/corporateActions';
import { isBestDate, otherBrokerSymbols } from '@/domain/otherBroker';
import type { StockSplit } from '@/domain/stockSplits';
import { readTaxSettings } from '@/features/tax/taxStore';
import { readAllSplits } from '@/features/transactions/splitStore';

/**
 * Merges statement-detected corporate actions (splits + ticker renames) with user/fetched stock splits,
 * deduplicating splits on the same symbol within 35 days so a split is never applied twice.
 */
export function mergeLedgerSplits(
  detected: readonly Split[],
  extra: readonly StockSplit[],
  exactDateFor: ReadonlySet<string> = new Set(),
): Split[] {
  const out: Split[] = [...detected];
  const dayNum = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

  for (const s of extra) {
    const ratio = new Decimal(s.to).div(s.from).toFixed();
    const t = dayNum(s.date);
    const dup = out.findIndex(
      (d) =>
        d.symbol.toUpperCase() === s.symbol.toUpperCase() &&
        Math.abs(dayNum(d.date) - t) <= 35 &&
        new Decimal(d.ratio).minus(ratio).abs().lte(0.01),
    );
    if (dup !== -1) {
      if (exactDateFor.has(s.symbol.toUpperCase()) && isBestDate(s, extra)) out[dup] = { ...out[dup]!, date: s.date };
    } else {
      out.push({
        market: 'OFFSHORE',
        symbol: s.symbol.toUpperCase(),
        date: s.date,
        ratio,
      });
    }
  }
  return out;
}

/**
 * Reads corporate actions (from monthly statements) + manual/fetched splits from DB
 * and returns adjusted transactions + deduplicated Split[] ready for runLedger().
 */
export async function loadSplitAdjustedLedgerInput(
  db: EmidDB,
  transactions: readonly Transaction[],
  documents: readonly SourceDocument[],
): Promise<{ transactions: Transaction[]; splits: Split[] }> {
  const [taxSettings, extraSplits] = await Promise.all([
    readTaxSettings(db).catch(() => null),
    readAllSplits(db).catch(() => [] as StockSplit[]),
  ]);
  const ignored = new Set(taxSettings?.ignoredCorporateActions ?? []);
  const statements = documents
    .filter((d) => !d.ignoredAt && !d.voidedBy && d.statement?.asOf)
    .map((d) => d.statement!);

  const adjusted = adjustForCorporateActions(statements, transactions, ignored);
  const splits = mergeLedgerSplits(adjusted.splits, extraSplits, otherBrokerSymbols(adjusted.transactions));
  return { transactions: adjusted.transactions, splits };
}
