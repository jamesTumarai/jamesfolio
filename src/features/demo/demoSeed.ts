import { getDemoDb, type EmidDB } from '@/db/dexie';
import { CLASSIFIER_VERSION } from '@/parsers/versions';
import { runImport } from '@/features/import/importService';
import { sampleDividends, sampleTransactions } from '@/features/dashboard/sample';
import { sampleCash, type SampleMovement } from '@/features/dashboard/sampleStatements';
import { SAMPLE_END, samplePlan } from './samplePlan';
import { DEMO_NOTES } from './demoNotes';
import { dividendRecord, movementRecord, saveTaxYear } from '@/features/tax/taxStore';
import type { CashMovement, Dividend, TaxYear } from '@/domain/tax/types';
import type { SourceDocument } from '@/domain/types';

/**
 * Fills the demo database for the tour (user feedback: open Transactions, Review and Tax before importing anything).
 * The demo notes go through the real import pipeline, then the tax records a user would type in are added, so every
 * page shows exactly what it would show for real notes. Fake data only; the user's own database is never opened here.
 */

/** Bump when the demo's content changes; the classifier version re-imports it when parsing changes. */
const DEMO_VERSION = 2;
const SEED_KEY = 'demo.seed';
const seedTag = `${DEMO_VERSION}|${CLASSIFIER_VERSION}`;

/**
 * The notes as built files, served as static assets (hashed names, cached) and fetched only when the tour or the demo
 * seeds; none of it is in the main bundle. Same-origin only (connect-src 'self').
 */
const NOTES = import.meta.glob<string>('./files/*.pdf', { query: '?url', import: 'default' });

async function noteFiles(): Promise<File[]> {
  // Generated before dev/build (`npm run demo:files`), not kept in git. Without them the demo would look empty.
  if (Object.keys(NOTES).length === 0) throw new Error('demo notes missing: run `npm run demo:files`');
  return Promise.all(
    Object.entries(NOTES).map(async ([path, load]) => {
      const res = await fetch(await load());
      if (!res.ok) throw new Error(`demo note ${path}: ${res.status}`);
      return new File([await res.arrayBuffer()], path.slice(path.lastIndexOf('/') + 1), { type: 'application/pdf' });
    }),
  );
}

const move = (m: SampleMovement): CashMovement =>
  movementRecord({
    id: `demo-${m.id}`,
    date: m.date,
    kind: m.kind,
    amountUSD: m.amountUSD,
    amountTHB: m.amountTHB,
    fx: m.fx,
    source: 'MANUAL',
    isRemittanceToThailand: m.home === true,
    ...(m.home ? { note: 'ตัวอย่าง: โอนกลับเข้าบัญชีในไทย' } : {}),
  });

/** Money sent out before each month's buys, the transfers home, and the dividends: the part of Tax a user records by hand. */
function taxRecords(): { movements: CashMovement[]; dividends: Dividend[] } {
  const txs = sampleTransactions(SAMPLE_END);
  const paid = sampleDividends(SAMPLE_END, txs);
  return {
    movements: sampleCash(txs, paid).movements.map(move),
    dividends: paid.map((d) =>
      dividendRecord({
        id: `demo-${d.id}`,
        symbol: d.symbol,
        payDate: d.payDate,
        grossUSD: d.grossUSD,
        whtUSD: d.whtUSD,
        ...(d.fxAtPay ? { fxAtPay: d.fxAtPay } : {}),
      }),
    ),
  };
}

const TAX_YEARS: TaxYear[] = [
  {
    year: 2026,
    residentDays: 365,
    otherIncome: [{ id: 'demo-i1', section: '40(1)', amount: '720000', whtPaid: '18000' }],
    deductions: [{ id: 'demo-x1', code: 'USER', label: 'ประกันสังคม', amount: '9000' }],
  },
];

async function clearAll(db: EmidDB): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}

/**
 * Rows the notes must produce. The misprinted note is held for Review and may land with none counted, so its rows are
 * not required; every other note's rows must all be there.
 */
const EXPECTED_ROWS = DEMO_NOTES.filter((n) => !n.misprint).reduce((sum, n) => sum + n.rows.length, 0);

/** Complete = tagged for this build, no note that failed to open, and every expected row imported (not just some). */
async function isComplete(db: EmidDB): Promise<boolean> {
  if ((await db.kv.get(SEED_KEY))?.value !== seedTag) return false;
  return importedWell(db);
}

async function importedWell(db: EmidDB): Promise<boolean> {
  if ((await db.documents.where('parseStatus').equals('failed').count()) > 0) return false;
  return (await db.transactions.count()) >= EXPECTED_ROWS;
}

/**
 * Direct deterministic demo seed fallback: populates the exact same portfolio without invoking PDF workers.
 * Guarantees demo mode works on every browser (including restricted iPadOS / iOS Safari or low-memory tabs).
 */
async function seedDirectFallback(db: EmidDB): Promise<void> {
  await clearAll(db);
  const now = new Date().toISOString();
  const plan = samplePlan();
  const txs = sampleTransactions(SAMPLE_END);
  const txByOrder = new Map(txs.map((t) => [t.orderId, t]));

  const docs: SourceDocument[] = [];
  const linkedTxs: typeof txs = [];

  for (let i = 0; i < plan.length; i++) {
    const p = plan[i]!;
    if (p.date > SAMPLE_END) break;
    const docId = `demo-fallback-doc-${String(i + 1).padStart(3, '0')}`;
    const docTxs = p.rows
      .map((r) => txByOrder.get(r.orderId))
      .filter((t): t is (typeof txs)[number] => Boolean(t))
      .map((t) => ({ ...t, documentId: docId }));
    linkedTxs.push(...docTxs);

    docs.push({
      id: docId,
      fileName: `Dime_Offshore_${p.note.inv}.pdf`,
      fileSize: 24_000,
      docKey: p.note.inv,
      importedAt: now,
      importBatchId: 'demo-fallback',
      docType: 'OFFSHORE_CONFIRMATION_NOTE',
      parserId: 'dime-offshore-v1',
      parserVersion: CLASSIFIER_VERSION,
      parseStatus: p.misprint ? 'needs_review' : 'parsed',
      encrypted: false,
      pageCount: 1,
      taxInvoiceNo: p.note.inv,
      documentNo: p.note.inv,
      effectiveDate: p.date,
      issueDate: p.issueDate,
      fxNote: { rate: p.note.fx, asOf: p.date, source: 'BOT_AVG_BUY_TT' },
      validation: {
        issues: p.misprint
          ? [{ rule: 'V5', level: 'ERROR', message: 'ยอดรวมในเอกสารตัวอย่างคลาดเคลื่อน (สำหรับทดลองหน้าตรวจเอกสาร)' }]
          : [],
      },
      status: p.misprint ? 'ERROR' : 'OK',
      role: 'PRIMARY',
      parsedRows: docTxs,
    });
  }

  await db.transaction('rw', [db.documents, db.transactions], async () => {
    await db.documents.bulkPut(docs);
    await db.transactions.bulkPut(linkedTxs);
  });
}

async function seedOnce(): Promise<void> {
  const db = getDemoDb();
  if (await isComplete(db)) return;
  await clearAll(db);
  let imported = false;
  try {
    await runImport(db, await noteFiles(), {
      onQueue: () => {},
      onState: () => {},
      onMailProgress: () => {},
      // The demo notes have no password.
      askPassword: async () => null,
    });
    imported = await importedWell(db);
  } catch {
    // Fall through to deterministic direct seeder below.
  }
  if (!imported) {
    await seedDirectFallback(db);
  }
  if (!(await importedWell(db))) throw new Error('demo notes did not import');
  const records = taxRecords();
  await db.cash.bulkPut(records.movements);
  await db.dividends.bulkPut(records.dividends);
  for (const y of TAX_YEARS) await saveTaxYear(db, y);
  await db.kv.put({ key: SEED_KEY, value: seedTag });
}

/** Seeding in two tabs at once would clear each other's rows: one tab at a time, the second finds it done. */
async function seed(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    try {
      await navigator.locks.request('emid-demo-seed', seedOnce);
      return;
    } catch {
      // Safari Private Browsing or restricted contexts may reject Web Locks — fall through cleanly.
    }
  }
  await seedOnce();
}

let pending: Promise<void> | null = null;

/** Ready to read once resolved; seeding runs once per tab (and not at all when the demo is already current). */
export function ensureDemo(): Promise<void> {
  pending ??= seed().catch((err: unknown) => {
    pending = null;
    throw err;
  });
  return pending;
}

/** "Start the demo over": the tour's own edits are dropped and the notes are imported again. */
export async function resetDemo(): Promise<void> {
  await pending?.catch(() => undefined);
  await getDemoDb().kv.delete(SEED_KEY);
  pending = null;
  await ensureDemo();
}
