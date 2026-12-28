import { useMemo, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileSpreadsheet, PenLine, Plus, Trash2, Upload } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { getRealDb } from '@/db/dexie';
import { bumpDataRev } from '@/db/dataRev';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CustomSelect } from '@/components/ui/select';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import { Button } from '@/components/ui/button';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip } from '@/features/dashboard/fmt';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import {
  buildManualDocument,
  buildManualTransaction,
  CSV_TEMPLATE,
  guessCsvMapping,
  mapCsvRowsToDrafts,
  parseCsv,
  type CsvMapping,
  type CsvTable,
} from './csvImport';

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
  const [defaultFx, setDefaultFx] = useState(34);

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

  const submitManual = async () => {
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
    await db.transactions.delete(id);
    await bumpDataRev(db);
    toast.info(th ? 'ลบรายการที่บันทึกเองแล้ว' : 'Deleted manual transaction');
  };

  const onCsvFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsv(text);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      toast.error(th ? 'ไม่พบข้อมูลในไฟล์ CSV นี้' : 'No rows found in this CSV file');
      return;
    }
    setCsvName(file.name);
    setCsvTable(parsed);
    setMapping(guessCsvMapping(parsed.headers));
  };

  const csvPreview = useMemo(() => {
    if (!csvTable || !mapping) return null;
    return mapCsvRowsToDrafts(csvTable.rows, mapping, defaultFx);
  }, [csvTable, mapping, defaultFx]);

  const importCsv = async () => {
    if (!csvPreview || csvPreview.drafts.length === 0) return;
    setSaving(true);
    try {
      const db = getRealDb();
      const docId = `manual_csv_${Date.now()}`;
      const txs = csvPreview.drafts.map((d, i) => buildManualTransaction(d, docId, i));
      const doc = buildManualDocument(docId, csvName || 'CSV Import', txs);
      await db.transaction('rw', db.documents, db.transactions, async () => {
        await db.documents.put(doc);
        await db.transactions.bulkPut(txs);
      });
      await bumpDataRev(db);
      toast.success(
        th
          ? `นำเข้า ${txs.length} รายการจาก ${csvName} เรียบร้อย!`
          : `Imported ${txs.length} transactions from ${csvName}!`,
      );
      setCsvTable(null);
      setMapping(null);
      setCsvName('');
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
                  {th ? `ราคาต่อหุ้น (${market === 'TH' ? '฿' : '$'})` : `Price per Share (${market === 'TH' ? 'THB' : 'USD'})`}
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
              {th ? 'รองรับ IBKR, Webull, InnovestX, Streaming หรือไฟล์ Excel ที่บันทึกเป็น CSV' : 'Works with IBKR, Webull, InnovestX, Streaming & spreadsheets'}
            </span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onCsvFile(e)} />
          </label>

          {csvTable && mapping && (
            <>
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

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/35 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="num font-semibold text-positive" data-unmasked>
                    {th
                      ? `พร้อมนำเข้า ${csvPreview?.drafts.length ?? 0} รายการ`
                      : `Ready to import: ${csvPreview?.drafts.length ?? 0} rows`}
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
                      onChange={(e) => setDefaultFx(Number(e.target.value) || 34)}
                      className="num h-8 w-20 rounded-lg border bg-background px-2 text-xs text-foreground"
                    />
                  </label>
                </div>
                <Button disabled={saving || !csvPreview?.drafts.length} onClick={() => void importCsv()} className="rounded-full px-5">
                  <Plus className="size-4" aria-hidden />
                  {th
                    ? `นำเข้า ${csvPreview?.drafts.length ?? 0} รายการลงพอร์ต`
                    : `Import ${csvPreview?.drafts.length ?? 0} Rows`}
                </Button>
              </div>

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
                      {csvPreview.drafts.slice(0, 8).map((d, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2">{d.tradeDate}</td>
                          <td className="px-3 py-2 font-bold">
                            <span className="inline-flex items-center gap-1.5">
                              <TickerLogo symbol={d.symbol} size="xs" />
                              <span>{d.symbol}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <span className={d.type === 'BUY' ? 'font-semibold text-positive' : 'font-semibold text-negative'}>
                              {d.type}
                            </span>
                          </td>
                          <td className="num px-3 py-2 text-right">{d.units}</td>
                          <td className="num px-3 py-2 text-right">{d.unitPrice}</td>
                          <td className="px-3 py-2 text-right">{d.currency}</td>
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
