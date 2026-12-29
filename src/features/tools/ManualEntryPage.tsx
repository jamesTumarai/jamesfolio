import { useMemo, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileSpreadsheet, PenLine, Plus, Trash2, Upload } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { getRealDb, type EmidDB } from '@/db/dexie';
import { bumpDataRev } from '@/db/dataRev';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CustomSelect } from '@/components/ui/select';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel, isOptionSymbol } from '@/domain/options';
import { Button } from '@/components/ui/button';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip } from '@/features/dashboard/fmt';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import type { Transaction } from '@/domain/types';
import { dividendRecord } from '@/features/tax/taxStore';
import { CSV_BATCH_PREFIX, isOtherBroker } from '@/domain/otherBroker';
import { seriesKey } from '@/features/experimental/priceKey';
import { readSeries } from '@/features/experimental/priceStore';
import { readAllSplits } from '@/features/transactions/splitStore';
import {
  buildManualDocument,
  buildManualTransaction,
  CSV_TEMPLATE,
  dividendRowKey,
  dropAlreadyImported,
  guessCsvMapping,
  mapCsvRowsToDrafts,
  parseCsv,
  tradeRowKey,
  type CsvMapping,
  type CsvTable,
} from './csvImport';
import {
  checkWebull,
  isWebullDoc,
  isWebullStatement,
  maybeTwice,
  rateOn,
  storedRates,
  parseWebullStatement,
  WebullError,
  webullDocKey,
  webullErrorText,
  webullMonths,
  webullTable,
  WEBULL_BATCH_PREFIX,
  type WebullStatement,
} from './webullStatement';

interface Question {
  key: string;
  lines: string[];
  from: 'form' | 'csv' | 'remove';
}

async function removeWebull(db: EmidDB) {
  await db.documents.bulkDelete((await db.documents.toCollection().primaryKeys()).filter(isWebullDoc));
  await db.transactions.filter((t) => isWebullDoc(t.documentId)).delete();
}

async function removeRows(db: EmidDB, ids: readonly string[]) {
  const gone = new Set(ids);
  const rows = (await db.transactions.bulkGet([...ids])).filter((t) => !!t);
  for (const docId of new Set(rows.map((t) => t.documentId))) {
    const doc = await db.documents.get(docId);
    if (doc) await db.documents.put({ ...doc, parsedRows: (doc.parsedRows ?? []).filter((t) => !gone.has(t.id)) });
  }
  await db.transactions.bulkDelete([...ids]);
}

type Mode = 'manual' | 'csv';

export function ManualEntryPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [mode, setMode] = useState<Mode>('manual');

  // Manual trade form state
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [symbol, setSymbol] = useState('');
  const [type, setType] = useState<'BUY' | 'SEL'>('BUY');
  const [market, setMarket] = useState<'OFFSHORE' | 'TH'>('OFFSHORE');
  const [units, setUnits] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [fee, setFee] = useState('0');
  const [fx, setFx] = useState('34.00');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // CSV importer state
  const [csvName, setCsvName] = useState('');
  const [csvTable, setCsvTable] = useState<CsvTable | null>(null);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [webull, setWebull] = useState<WebullStatement[]>([]);
  const hasWebull = useLiveQuery(async () => webullMonths(await getRealDb().documents.toArray()).length > 0, []);
  const [question, setQuestion] = useState<Question | null>(null);
  const [typedFx, setDefaultFx] = useState<number | null>(null);
  const defaultFx = typedFx ?? Number(data.latestFx.toFixed(4));

  const manualTxs = useLiveQuery(async () => {
    const all = await getRealDb().transactions.toArray();
    return all
      .filter((t) => t.manualOverride && t.documentId.startsWith('manual_'))
      .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
  }, []);

  const preview = useMemo(() => {
    const u = Number(units) || 0;
    const p = Number(unitPrice) || 0;
    const f = Number(fee) || 0;
    const rate = market === 'TH' ? 1 : Number(fx) || 34;
    const gross = u * p;
    const total = type === 'BUY' ? gross + f : Math.max(0, gross - f);
    const effUnit = u > 0 ? total / u : 0;
    return { gross, total, totalTHB: total * rate, effUnit };
  }, [units, unitPrice, fee, fx, market, type]);

  const manualChart = useMemo<ChartOption>(() => {
    if (!manualTxs || manualTxs.length === 0) return {};
    const bySym = new Map<string, { buy: number; sell: number }>();
    for (const t of manualTxs) {
      const val = Number(t.total.thb ?? 0) || Number(t.total.ccy) * (t.currency === 'THB' ? 1 : 34);
      const cur = bySym.get(t.symbol) ?? { buy: 0, sell: 0 };
      if (t.type === 'BUY') cur.buy += val;
      else cur.sell += val;
      bySym.set(t.symbol, cur);
    }
    const entries = [...bySym.entries()].sort((a, b) => b[1].buy + b[1].sell - (a[1].buy + a[1].sell)).slice(0, 8);
    return {
      tooltip: { ...shadowTooltip(theme), valueFormatter: (v: number) => `฿${money(v, locale, 0)}` },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 10, itemHeight: 8 },
      grid: { left: 8, right: 12, top: 30, bottom: 20, containLabel: true },
      xAxis: { type: 'category', data: entries.map(([s]) => s), ...axisStyle(theme), splitLine: { show: false } },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'ซื้อ' : 'Buy',
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: { color: theme.positive, borderRadius: [5, 5, 0, 0] },
          data: entries.map(([, v]) => Math.round(v.buy)),
        },
        {
          name: th ? 'ขาย' : 'Sell',
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: { color: theme.negative, borderRadius: [5, 5, 0, 0] },
          data: entries.map(([, v]) => Math.round(v.sell)),
        },
      ],
    };
  }, [manualTxs, theme, th, locale]);

  const mustAsk = (
    from: Question['from'],
    confirmed: string,
    incoming: readonly Transaction[],
    hits: readonly Transaction[],
    lines: readonly string[],
  ) => {
    if (hits.length === 0 && lines.length === 0) return false;
    const rows = incoming.map((t) => [t.tradeDate, t.symbol, t.type, t.units, t.unitPrice, t.impliedFx].join('|'));
    const same = hits.map((t) => [t.tradeDate, t.symbol, t.type, t.units, t.unitPrice].join('|'));
    const key = JSON.stringify([from, rows, same, lines]);
    if (key === confirmed) return false;
    const named = hits.map((t) => `${t.symbol} ${t.tradeDate} ${t.type} ${t.units}`).join(', ');
    const repeat = th ? `อาจซ้ำกับไฟล์ Webull: ${named}` : `May already be in the Webull files: ${named}`;
    setQuestion({ key, from, lines: [...(hits.length > 0 ? [repeat] : []), ...lines] });
    return true;
  };

  const deleteWebull = async () => {
    const db = getRealDb();
    try {
      await db.transaction('rw', db.documents, db.transactions, () => removeWebull(db));
      await bumpDataRev(db);
    } catch {
      toast.error(th ? 'ลบไม่สำเร็จ ลองใหม่อีกครั้ง' : 'Could not remove; try again');
      return;
    }
    setQuestion(null);
    toast.info(th ? 'ลบข้อมูล Webull ทั้งชุดแล้ว' : 'Webull data removed');
  };

  const answer = () => {
    if (!question) return;
    if (question.from === 'remove') void deleteWebull();
    else if (question.from === 'form') void submitManual(question.key);
    else void importCsv(question.key);
  };

  const questionBox = (...from: Question['from'][]) =>
    question &&
    from.includes(question.from) && (
      <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.05] px-4 py-3 text-xs" data-testid="import-question">
        {question.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="rounded-full" onClick={() => setQuestion(null)}>
            {th ? 'ยกเลิก' : 'Cancel'}
          </Button>
          <Button size="sm" className="rounded-full" disabled={saving} onClick={answer} data-testid="import-confirm">
            {question.from === 'remove' ? (th ? 'ลบทั้งชุด' : 'Remove all') : th ? 'ตรวจแล้ว บันทึกต่อ' : 'Checked, save anyway'}
          </Button>
        </div>
      </div>
    );

  const submitManual = async (confirmed = '') => {
    const sym = symbol.trim().toUpperCase();
    const u = Number(units);
    const p = Number(unitPrice);
    if (!sym || !(u > 0) || !(p > 0) || !tradeDate) {
      toast.error(th ? 'กรุณากรอกชื่อหุ้น จำนวนหุ้น และราคาให้ครบ' : 'Please fill symbol, shares, and price');
      return;
    }
    setSaving(true);
    try {
      const db = getRealDb();
      const docId = `manual_entry_${tradeDate.slice(0, 7)}`;
      const tx = buildManualTransaction(
        {
          tradeDate,
          symbol: sym,
          type,
          market,
          units: u,
          unitPrice: p,
          fee: Math.max(0, Number(fee) || 0),
          currency: market === 'TH' ? 'THB' : 'USD',
          fx: market === 'TH' ? 1 : Number(fx) || 34,
          note: note.trim() || undefined,
        },
        docId,
        0,
      );
      const hits = maybeTwice([tx], await db.transactions.toArray(), webullMonths(await db.documents.toArray()));
      if (mustAsk('form', confirmed, [tx], hits, [])) return;
      await db.transaction('rw', db.documents, db.transactions, async () => {
        const existing = await db.documents.get(docId);
        if (!existing) {
          await db.documents.put(buildManualDocument(docId, `Manual Entry (${tradeDate.slice(0, 7)})`, [tx]));
        } else {
          await db.documents.put({ ...existing, parsedRows: [...(existing.parsedRows ?? []), tx] });
        }
        await db.transactions.put(tx);
      });
      await bumpDataRev(db);
      setQuestion(null);
      setSymbol('');
      setUnits('');
      setUnitPrice('');
      setFee('0');
      setNote('');
      toast.success(th ? `บันทึกรายการ ${type} ${sym} ลงพอร์ตแล้ว` : `Saved ${type} ${sym} to your portfolio`);
    } finally {
      setSaving(false);
    }
  };

  const deleteManualTx = async (id: string) => {
    const db = getRealDb();
    await db.transaction('rw', db.documents, db.transactions, () => removeRows(db, [id]));
    await bumpDataRev(db);
    toast.info(th ? 'ลบรายการที่บันทึกเองแล้ว' : 'Deleted manual transaction');
  };

  const onCsvFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (files.length === 0) return;
    setCsvTable(null);
    setMapping(null);
    setCsvName('');
    setWebull([]);
    setQuestion(null);
    const tables = await Promise.all(files.map(async (f) => parseCsv(await f.text()))).catch(() => null);
    if (!tables) {
      toast.error(th ? 'เปิดไฟล์นี้ไม่ได้' : 'This file cannot be read');
      return;
    }
    let table = tables[0]!;
    let statements: WebullStatement[] = [];
    if (tables.some(isWebullStatement)) {
      try {
        statements = tables.map(parseWebullStatement);
        const rates = await readSeries(seriesKey('USD/THB', 'none'));
        const before = storedRates(await getRealDb().transactions.toArray());
        table = webullTable(statements, (date) => rateOn(rates, before, date));
      } catch (err) {
        if (!(err instanceof WebullError)) throw err;
        toast.error(webullErrorText(err, th));
        return;
      }
    } else if (files.length > 1) {
      toast.error(th ? 'เลือกทีละไฟล์ (หลายไฟล์ได้เฉพาะ Webull)' : 'Choose one file at a time (several only for Webull)');
      return;
    }
    if (table.headers.length === 0 || table.rows.length === 0) {
      toast.error(th ? 'ไม่พบข้อมูลในไฟล์ CSV นี้' : 'No rows found in this CSV file');
      return;
    }
    setCsvName(files.map((f) => f.name).join(', '));
    setCsvTable(table);
    setWebull(statements);
    setMapping(guessCsvMapping(table.headers));
  };

  const csvPreview = useMemo(() => {
    if (!csvTable || !mapping) return null;
    return mapCsvRowsToDrafts(csvTable.rows, mapping, defaultFx);
  }, [csvTable, mapping, defaultFx]);

  const csvCount = (csvPreview?.drafts.length ?? 0) + (csvPreview?.dividends.length ?? 0);

  const importCsv = async (confirmed = '') => {
    if (!csvPreview || csvCount === 0) return;
    setSaving(true);
    let saved = false;
    try {
      const db = getRealDb();
      const docId = `${webull.length > 0 ? WEBULL_BATCH_PREFIX : CSV_BATCH_PREFIX}${Date.now()}`;
      const [storedTxs, storedDividends] = await Promise.all([db.transactions.toArray(), db.dividends.toArray()]);
      const incoming = csvPreview.drafts.map((d, i) => buildManualTransaction(d, docId, i));
      const months = webullMonths(await db.documents.toArray());
      if (webull.length > 0) checkWebull(months, await readAllSplits(db), incoming, webull);
      const txs =
        webull.length > 0
          ? incoming
          : dropAlreadyImported(
              incoming,
              storedTxs.filter((t) => isOtherBroker(t.documentId)),
              tradeRowKey,
            );
      const hits = maybeTwice(txs, storedTxs, webull.length > 0 ? webull.map((w) => w.month) : months);
      const noRate = webull.length > 0 ? (csvTable?.rows.filter((r) => !r[mapping?.fx ?? -1]).length ?? 0) : 0;
      const rateLine = th
        ? `${noRate} รายการไม่มีเรตเงินบาทของวันนั้น จะใช้ ${defaultFx} แทน`
        : `${noRate} rows have no USD/THB rate for their day; ${defaultFx} will be used`;
      if (mustAsk('csv', confirmed, txs, hits, noRate > 0 ? [rateLine] : [])) return;
      const dividends = dropAlreadyImported(
        csvPreview.dividends.map((d, i) =>
          dividendRecord({ ...d, id: `${docId}_div_${i}`, source: 'CSV_IMPORT', batchId: docId }),
        ),
        storedDividends.filter((d) => isOtherBroker(d.batchId)),
        dividendRowKey,
      );
      const added = txs.length + dividends.length;
      const repeated = csvCount - added;
      if (added === 0) {
        toast.info(th ? 'ทุกรายการในไฟล์นี้เคยนำเข้าแล้ว' : 'Every row in this file was imported before');
        return;
      }
      const doc = {
        ...buildManualDocument(docId, csvName || 'CSV Import', txs),
        ...(webull.length > 0 ? { docKey: webullDocKey(webull.map((w) => w.month), docId) } : {}),
      };
      await db.transaction('rw', db.documents, db.transactions, db.dividends, async () => {
        if (webull.length > 0) await removeWebull(db);
        await db.documents.put(doc);
        await db.transactions.bulkPut(txs);
        await db.dividends.bulkPut(dividends);
      });
      saved = true;
      await bumpDataRev(db);
      toast.success(
        th
          ? `นำเข้า ${added} รายการจาก ${csvName} เรียบร้อย!${repeated > 0 ? ` (ข้ามรายการซ้ำ ${repeated})` : ''}`
          : `Imported ${added} rows from ${csvName}!${repeated > 0 ? ` (${repeated} repeated rows skipped)` : ''}`,
      );
      setCsvTable(null);
      setMapping(null);
      setCsvName('');
      setWebull([]);
      setQuestion(null);
    } catch (err) {
      toast.error(
        err instanceof WebullError
          ? webullErrorText(err, th)
          : saved
            ? th
              ? 'นำเข้าแล้ว แต่หน้าจอยังไม่อัปเดต ให้รีเฟรชหน้านี้'
              : 'Imported, but the page did not refresh; reload it'
            : th
              ? 'บันทึกไม่สำเร็จ ยังไม่ได้นำเข้าอะไร'
              : 'Could not save; nothing was imported',
      );
    } finally {
      setSaving(false);
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jamesfolio-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const colOptions = useMemo(() => {
    const base = [{ value: '-1', label: th ? '— ไม่ใช้คอลัมน์นี้ —' : '— None —' }];
    if (!csvTable) return base;
    return [...base, ...csvTable.headers.map((h, i) => ({ value: String(i), label: `${i + 1}. ${h}` }))];
  }, [csvTable, th]);

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'บันทึกรายการเอง & นำเข้า CSV' : 'Manual Trade Entry & CSV Importer'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'เพิ่มรายการซื้อขายเองโดยไม่ต้องรอ PDF หรือนำเข้า CSV จาก IBKR, Webull, InnovestX, Streaming มารวมในพอร์ตเดียว'
              : 'Record buys/sells directly without PDFs, or import CSV exports from IBKR, Webull, InnovestX, or spreadsheets.'}
          </p>
        </div>

        <SegmentedControl
          value={mode}
          onChange={setMode}
          ariaLabel={th ? 'โหมดเพิ่มข้อมูล' : 'Entry mode'}
          options={[
            {
              value: 'manual',
              label: (
                <>
                  <PenLine className="size-3.5" aria-hidden />
                  {th ? 'บันทึกรายการเอง' : 'Manual Entry'}
                </>
              ),
            },
            {
              value: 'csv',
              label: (
                <>
                  <FileSpreadsheet className="size-3.5" aria-hidden />
                  {th ? 'นำเข้า CSV โบรกอื่น' : 'CSV Importer'}
                </>
              ),
            },
          ]}
        />
      </div>

      <AnimatedSwitch viewKey={mode}>
      {mode === 'manual' ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <MotionCard delay={0.04} className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{th ? 'เพิ่มรายการซื้อ / ขาย' : 'Add Buy / Sell Transaction'}</h2>
              <div className="flex gap-2">
                <SegmentedControl
                  size="sm"
                  tone="primary"
                  value={type}
                  onChange={setType}
                  options={[
                    { value: 'BUY', label: th ? 'ซื้อ (BUY)' : 'BUY' },
                    { value: 'SEL', label: th ? 'ขาย (SELL)' : 'SELL' },
                  ]}
                />
                <SegmentedControl
                  size="sm"
                  value={market}
                  onChange={setMarket}
                  options={[
                    { value: 'OFFSHORE', label: 'US ($)' },
                    { value: 'TH', label: 'SET (฿)' },
                  ]}
                />
              </div>
            </div>

            {/* Quick pick chips from existing holdings */}
            {data.positions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">{th ? 'เลือกด่วน:' : 'Quick pick:'}</span>
                {data.positions.slice(0, 8).map((p) => (
                  <button
                    key={p.symbol}
                    type="button"
                    onClick={() => {
                      setSymbol(p.symbol);
                      setMarket(p.market === 'TH' ? 'TH' : 'OFFSHORE');
                      setUnitPrice(p.priceCcy.toFixed(2));
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                      symbol === p.symbol
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border/75 text-muted-foreground hover:border-foreground/25 hover:text-foreground',
                    )}
                  >
                    <TickerLogo symbol={p.symbol} size="xs" />
                    <span>{formatOptionLabel(p.symbol, true)}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">{th ? 'ชื่อหุ้น (Symbol)' : 'Ticker Symbol'}</span>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  placeholder={market === 'TH' ? 'เช่น PTT, ADVANC' : 'เช่น VOO, NVDA'}
                  className="h-11 w-full rounded-xl border bg-background px-3 text-sm font-semibold"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">{th ? 'วันที่ทำรายการ' : 'Trade Date'}</span>
                <input
                  type="date"
                  value={tradeDate}
                  onChange={(e) => setTradeDate(e.target.value)}
                  className="h-11 w-full rounded-xl border bg-background px-3 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">{th ? 'จำนวนหุ้น' : 'Shares / Units'}</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={units}
                  onChange={(e) => setUnits(e.target.value)}
                  placeholder="0.0000"
                  className="num h-11 w-full rounded-xl border bg-background px-3 text-sm font-semibold"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">
                  {isOptionSymbol(symbol)
                    ? th
                      ? 'ราคาต่อสัญญา ($, = ราคาต่อหุ้น × 100)'
                      : 'Price per Contract (USD, = per share × 100)'
                    : th
                      ? `ราคาต่อหุ้น (${market === 'TH' ? '฿' : '$'})`
                      : `Price per Share (${market === 'TH' ? 'THB' : 'USD'})`}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder="0.00"
                  className="num h-11 w-full rounded-xl border bg-background px-3 text-sm font-semibold"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">
                  {th ? `ค่าธรรมเนียม (${market === 'TH' ? '฿' : '$'})` : `Fee (${market === 'TH' ? 'THB' : 'USD'})`}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  className="num h-11 w-full rounded-xl border bg-background px-3 text-sm"
                />
              </label>

              {market === 'OFFSHORE' && (
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{th ? 'อัตราแลกเปลี่ยน (THB/USD)' : 'FX Rate (THB/USD)'}</span>
                  <input
                    type="number"
                    min={1}
                    step={0.05}
                    value={fx}
                    onChange={(e) => setFx(e.target.value)}
                    className="num h-11 w-full rounded-xl border bg-background px-3 text-sm"
                  />
                </label>
              )}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-muted-foreground">{th ? 'หมายเหตุ (ไม่บังคับ)' : 'Note (optional)'}</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={th ? 'เช่น ซื้อจาก IBKR, DCA ประจำเดือน...' : 'e.g. IBKR trade, monthly DCA...'}
                className="h-11 w-full rounded-xl border bg-background px-3 text-sm"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/75 bg-muted/35 px-4 py-3.5 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">{th ? 'ยอดรวมสุทธิโดยประมาณ' : 'Estimated Net Total'}</p>
                <p className="num text-base font-extrabold">
                  {market === 'TH' ? '฿' : '$'}
                  {preview.total.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {market === 'OFFSHORE' && (
                    <span className="ml-2 text-xs font-medium text-muted-foreground">
                      (≈ ฿{preview.totalTHB.toLocaleString(locale, { maximumFractionDigits: 0 })})
                    </span>
                  )}
                </p>
                {preview.effUnit > 0 && (
                  <p className="num text-[11px] text-muted-foreground">
                    {th ? 'ราคาสุทธิรวมค่าธรรมเนียม' : 'Effective unit'}: {market === 'TH' ? '฿' : '$'}
                    {preview.effUnit.toFixed(2)}
                  </p>
                )}
              </div>
              <Button onClick={() => void submitManual()} disabled={saving} className="rounded-full px-5">
                <Plus className="size-4" aria-hidden />
                {th ? 'บันทึกลงพอร์ต' : 'Save Transaction'}
              </Button>
            </div>
            {questionBox('form')}
          </MotionCard>

          <MotionCard delay={0.08} className="space-y-4 p-5">
            <h2 className="text-sm font-semibold">
              {th
                ? `รายการที่บันทึกเอง / นำเข้า CSV (${manualTxs?.length ?? 0})`
                : `Manual & CSV Transactions (${manualTxs?.length ?? 0})`}
            </h2>
            {manualTxs && manualTxs.length > 0 && (
              <EChart option={manualChart} height={175} label="Manual Activity" theme={theme} />
            )}
            {!manualTxs || manualTxs.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                {th
                  ? 'ยังไม่มีรายการที่บันทึกเอง — รายการที่เพิ่มจะคำนวณรวมกับพอร์ตหลักและภาษีทันที'
                  : 'No manual entries yet — any trade you add merges seamlessly into your portfolio ledger.'}
              </p>
            ) : (
              <div className="max-h-[340px] space-y-2 overflow-y-auto">
                {manualTxs.slice(0, 30).map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-background/45 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-bold',
                            t.type === 'BUY' ? 'bg-positive/15 text-positive' : 'bg-negative/15 text-negative',
                          )}
                        >
                          {t.type}
                        </span>
                        <TickerLogo symbol={t.symbol} size="xs" />
                        <span className="font-bold">{formatOptionLabel(t.symbol, true)}</span>
                        <span className="text-muted-foreground">{t.tradeDate}</span>
                      </div>
                      <p className="num mt-0.5 text-muted-foreground">
                        {t.units} @ {t.currency === 'THB' ? '฿' : '$'}
                        {t.effectivePrice} {t.userNote ? `· ${t.userNote}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteManualTx(t.id)}
                      aria-label="Delete"
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-danger"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </MotionCard>
        </div>
      ) : (
        <MotionCard delay={0.04} className="space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">{th ? 'นำเข้าไฟล์ CSV จากโบรกเกอร์อื่น' : 'Import Generic Brokerage CSV'}</h2>
              <p className="text-xs text-muted-foreground">
                {th
                  ? 'เลือกไฟล์ .csv จากเครื่อง แล้วตรวจสอบการจับคู่คอลัมน์ก่อนนำเข้า — ประมวลผลในเครื่อง 100%'
                  : 'Select any .csv file, verify the column mapping, and import locally in your browser.'}
              </p>
            </div>
            <Button variant="secondary" size="sm" className="rounded-full" onClick={downloadTemplate}>
              <Download className="size-3.5" aria-hidden />
              {th ? 'ดาวน์โหลดไฟล์ตัวอย่าง CSV' : 'Download CSV Template'}
            </Button>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-border/85 bg-muted/20 px-6 py-10 text-center transition hover:border-primary/50 hover:bg-muted/35">
            <Upload className="size-7 text-primary" aria-hidden />
            <span className="text-sm font-semibold">
              {csvName || (th ? 'คลิกเพื่อเลือกไฟล์ .csv จากเครื่อง' : 'Click to choose a .csv file')}
            </span>
            <span className="text-xs text-muted-foreground">
              {th ? 'รองรับ IBKR, Webull, InnovestX, Streaming หรือไฟล์ Excel ที่บันทึกเป็น CSV (Webull: เลือก Monthly Statement ทุกเดือนพร้อมกัน)' : 'Works with IBKR, Webull, InnovestX, Streaming & spreadsheets (Webull: choose every Monthly Statement together)'}
            </span>
            <input type="file" accept=".csv,text/csv" multiple className="sr-only" onChange={(e) => void onCsvFile(e)} />
          </label>

          {hasWebull && (
            <button
              type="button"
              className="text-xs text-muted-foreground underline hover:text-danger"
              onClick={() =>
                setQuestion({
                  key: '',
                  from: 'remove',
                  lines: [th ? 'ลบรายการที่นำเข้าจาก Webull ทั้งหมดออกจากพอร์ต?' : 'Remove every row imported from Webull?'],
                })
              }
            >
              {th ? 'ลบข้อมูล Webull ทั้งชุด' : 'Remove Webull data'}
            </button>
          )}
          {questionBox('remove')}

          {csvTable && mapping && (
            <>
              {webull.length === 0 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ['date', th ? 'คอลัมน์วันที่ *' : 'Date Column *'],
                    ['symbol', th ? 'คอลัมน์ชื่อหุ้น *' : 'Symbol Column *'],
                    ['type', th ? 'คอลัมน์ประเภท (BUY/SELL)' : 'Side / Action'],
                    ['units', th ? 'คอลัมน์จำนวนหุ้น *' : 'Shares / Qty *'],
                    ['price', th ? 'คอลัมน์ราคาต่อหุ้น *' : 'Unit Price *'],
                    ['fee', th ? 'คอลัมน์ค่าธรรมเนียม' : 'Fee / Comm'],
                    ['currency', th ? 'คอลัมน์สกุลเงิน' : 'Currency'],
                    ['fx', th ? 'คอลัมน์อัตราแลกเปลี่ยน' : 'FX Rate'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1 text-xs">
                    <span className="text-muted-foreground">{label}</span>
                    <CustomSelect
                      className="h-10 w-full"
                      value={String(mapping[key])}
                      onValueChange={(v) => setMapping({ ...mapping, [key]: Number(v) })}
                      options={colOptions}
                    />
                  </div>
                ))}
              </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/35 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="num font-semibold text-positive" data-unmasked>
                    {th
                      ? `พร้อมนำเข้า ${csvCount} รายการ (ปันผล ${csvPreview?.dividends.length ?? 0})`
                      : `Ready to import: ${csvCount} rows (${csvPreview?.dividends.length ?? 0} dividends)`}
                  </span>
                  {(csvPreview?.skipped ?? 0) > 0 && (
                    <span className="num text-xs text-muted-foreground" data-unmasked>
                      ({th ? `ข้าม ${csvPreview?.skipped} แถวที่ไม่ครบ` : `skipped ${csvPreview?.skipped} incomplete`})
                    </span>
                  )}
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{th ? 'FX เริ่มต้น:' : 'Default FX:'}</span>
                    <input
                      type="number"
                      step={0.1}
                      value={defaultFx}
                      onChange={(e) => setDefaultFx(Number(e.target.value) || null)}
                      className="num h-8 w-20 rounded-lg border bg-background px-2 text-xs text-foreground"
                    />
                  </label>
                </div>
                <Button
                  disabled={saving || csvCount === 0 || question?.from === 'csv'}
                  onClick={() => void importCsv()}
                  className="rounded-full px-5"
                >
                  <Plus className="size-4" aria-hidden />
                  {th
                    ? `นำเข้า ${csvCount} รายการลงพอร์ต`
                    : `Import ${csvCount} Rows`}
                </Button>
              </div>

              {questionBox('csv')}

              {csvPreview && csvPreview.drafts.length > 0 && (
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b bg-muted/35 text-muted-foreground">
                        <th className="px-3 py-2">{th ? 'วันที่' : 'Date'}</th>
                        <th className="px-3 py-2">{th ? 'หุ้น' : 'Symbol'}</th>
                        <th className="px-3 py-2">{th ? 'ประเภท' : 'Side'}</th>
                        <th className="px-3 py-2 text-right">{th ? 'จำนวน' : 'Qty'}</th>
                        <th className="px-3 py-2 text-right">{th ? 'ราคา' : 'Price'}</th>
                        <th className="px-3 py-2 text-right">{th ? 'สกุลเงิน' : 'CCY'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {csvPreview.drafts.slice(0, webull.length > 0 ? undefined : 8).map((d, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2">{d.tradeDate}</td>
                          <td className="px-3 py-2 font-bold">
                            <span className="inline-flex items-center gap-1.5">
                              <TickerLogo symbol={d.symbol} size="xs" />
                              <span>{formatOptionLabel(d.symbol, true)}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <span className={d.type === 'BUY' ? 'font-semibold text-positive' : 'font-semibold text-negative'}>
                              {d.type}
                            </span>
                          </td>
                          <td className="num px-3 py-2 text-right">{d.units}</td>
                          <td className="num px-3 py-2 text-right">{d.unitPrice}</td>
                          <td className="px-3 py-2 text-right">
                            {d.currency}
                            {d.currency === 'USD' && ` @ ${d.fx.toFixed(2)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </MotionCard>
      )}
      </AnimatedSwitch>
    </PageShell>
  );
}
