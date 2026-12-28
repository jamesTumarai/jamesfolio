import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Calculator, ExternalLink, Scale, Split as SplitIcon, Tag, Trash2, X } from 'lucide-react';
import { useTickerDrawer } from '@/app/tickerDrawerStore';
import { usePrefs } from '@/app/prefs';
import { getDb, getDemoDb, getRealDb } from '@/db/dexie';
import { runLedger, type Split } from '@/domain/lots';
import type { Transaction } from '@/domain/types';
import type { Dividend } from '@/domain/tax/types';
import type { StockSplit } from '@/domain/stockSplits';
import { loadSplitAdjustedLedgerInput } from '@/features/tools/applySplits';
import { addManualSplit, readManualSplits, removeManualSplit } from '@/features/transactions/splitStore';
import { formatDate } from '@/lib/formatDate';
import { readPref, writePref } from '@/lib/safeStorage';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel, isOptionTx, OPTIONS_BUCKET, parseOptionSymbol } from '@/domain/options';
import { cn } from '@/lib/cn';

const JOURNAL_KEY = 'jamesfolio.journal.v1';
const JOURNAL_TAGS = ['#Core', '#DCA', '#BuyTheDip', '#LongTerm', '#Dividend', '#Growth', '#Earnings'] as const;

interface JournalEntry {
  tags: string[];
  note: string;
  updatedAt?: string;
}

const num = (s: string | null | undefined) => (s ? Number(s) || 0 : 0);

export function TickerDrawer() {
  const symbol = useTickerDrawer((s) => s.symbol);
  const close = useTickerDrawer((s) => s.close);
  const locale = usePrefs((s) => s.locale);
  const navigate = useNavigate();
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [splits, setSplits] = useState<Split[]>([]);
  const [manualSplits, setManualSplits] = useState<StockSplit[]>([]);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitDate, setSplitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [splitFrom, setSplitFrom] = useState('1');
  const [splitTo, setSplitTo] = useState('10');
  const [reloadSeq, setReloadSeq] = useState(0);
  const [divs, setDivs] = useState<Dividend[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [journalMap, setJournalMap] = useState<Record<string, JournalEntry>>(() =>
    readPref<Record<string, JournalEntry>>(JOURNAL_KEY, {}),
  );
  const loading = symbol !== null && loadedFor !== symbol;

  const entry: JournalEntry = (symbol ? journalMap[symbol] : undefined) ?? { tags: [], note: '' };

  const saveEntry = (next: JournalEntry, showToast = false) => {
    if (!symbol) return;
    const updated = { ...journalMap, [symbol]: { ...next, updatedAt: new Date().toISOString() } };
    setJournalMap(updated);
    writePref(JOURNAL_KEY, updated);
    if (showToast) {
      toast.success(locale === 'th' ? `บันทึกโน้ตของ ${symbol} แล้ว` : `Saved note for ${symbol}`);
    }
  };

  const toggleTag = (tag: string) => {
    const tags = entry.tags.includes(tag) ? entry.tags.filter((t) => t !== tag) : [...entry.tags, tag];
    saveEntry({ ...entry, tags });
  };

  useEffect(() => {
    if (!symbol) return;
    let live = true;
    const load = async () => {
      try {
        let db = getDb();
        let allTx = await db.transactions.toArray();
        if (allTx.length === 0) {
          db = getRealDb();
          allTx = await db.transactions.toArray();
        }
        if (allTx.length === 0) {
          db = getDemoDb();
          allTx = await db.transactions.toArray();
        }
        const [allDivs, allDocs, savedManual] = await Promise.all([
          db.dividends.toArray(),
          db.documents.toArray(),
          readManualSplits(db).catch(() => [] as StockSplit[]),
        ]);
        const adjusted = await loadSplitAdjustedLedgerInput(
          db,
          allTx.filter((t) => !t.excludedReason),
          allDocs,
        );
        if (live) {
          const isOptBucket = symbol === OPTIONS_BUCKET;
          setTxs(
            adjusted.transactions.filter((t) => (isOptBucket ? isOptionTx(t) : t.symbol.toUpperCase() === symbol)),
          );
          setSplits(isOptBucket ? [] : adjusted.splits.filter((s) => s.symbol.toUpperCase() === symbol));
          setManualSplits(isOptBucket ? [] : savedManual.filter((s) => s.symbol.toUpperCase() === symbol));
          setDivs(isOptBucket ? [] : allDivs.filter((d) => d.symbol.toUpperCase() === symbol));
        }
      } finally {
        if (live) setLoadedFor(symbol);
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [symbol, reloadSeq]);

  const handleAddSplit = async () => {
    if (!symbol) return;
    const from = Math.max(1, Math.round(Number(splitFrom) || 0));
    const to = Math.max(1, Math.round(Number(splitTo) || 0));
    if (from === to || !splitDate) {
      toast.error(locale === 'th' ? 'อัตราส่วนแตกพาร์ต้องไม่เท่ากัน' : 'Split ratio from/to must differ');
      return;
    }
    try {
      await addManualSplit(getDb(), { symbol, date: splitDate, from, to });
      setSplitOpen(false);
      setReloadSeq((n) => n + 1);
      toast.success(
        locale === 'th'
          ? `บันทึกแตกพาร์ ${symbol} (${from} → ${to}) แล้ว อัปเดตต้นทุนทุกหน้าทันที`
          : `Saved ${symbol} split (${from} → ${to}) across all pages`,
      );
    } catch {
      toast.error(locale === 'th' ? 'กรุณาตรวจสอบวันที่และอัตราส่วนอีกครั้ง' : 'Invalid split date or ratio');
    }
  };

  const handleRemoveSplit = async (id: string) => {
    await removeManualSplit(getDb(), id);
    setReloadSeq((n) => n + 1);
    toast.info(locale === 'th' ? 'ลบรายการแตกพาร์แล้ว' : 'Removed manual stock split');
  };

  useEffect(() => {
    if (!symbol) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [symbol, close]);

  const stats = useMemo(() => {
    if (!symbol || txs.length === 0) return null;
    const ledger = runLedger({ transactions: txs, method: 'FIFO', splits });
    const pos = ledger.positions[0];
    const realizedCcy = ledger.matches.reduce((s, m) => s + num(m.gainCcy), 0);
    const realizedTHB = ledger.matches.reduce((s, m) => s + num(m.gainTHB), 0);
    const divNet = divs.reduce((s, d) => s + num(d.netUSD), 0);
    const buys = txs.filter((t) => t.type === 'BUY' || t.type === 'REW');
    const sells = txs.filter((t) => t.type === 'SEL');
    const sorted = [...txs].sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
    const ccy = pos?.currency ?? txs[0]?.currency ?? 'USD';
    const ccySym = ccy === 'THB' ? '฿' : '$';
    const estValueCcy = pos ? num(pos.units) * num(pos.lastPrice) : 0;
    const costCcy = pos ? num(pos.costBasisCcy) : 0;
    const unrealCcy = estValueCcy - costCcy;
    const unrealPct = costCcy > 0 ? (unrealCcy / costCcy) * 100 : 0;
    return {
      pos,
      ccy,
      ccySym,
      realizedCcy,
      realizedTHB,
      divNet,
      buys: buys.length,
      sells: sells.length,
      sorted,
      estValueCcy,
      costCcy,
      unrealCcy,
      unrealPct,
    };
  }, [symbol, txs, splits, divs]);

  const th = locale === 'th';
  const fmtMoney = (v: number, sym: string) =>
    `${sym}${v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <AnimatePresence>
      {symbol && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={symbol}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <TickerLogo symbol={symbol} size="lg" />
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-extrabold tracking-tight">{formatOptionLabel(symbol)}</h2>
                  <p className="truncate text-xs text-muted-foreground">
                    {parseOptionSymbol(symbol)
                      ? symbol
                      : th
                        ? 'สรุปข้อมูลรายตัว (Stock Deep-Dive)'
                        : 'Stock Deep-Dive Summary'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {loading ? (
                <div className="space-y-3">
                  <div className="skeleton-shimmer h-24 rounded-2xl" />
                  <div className="skeleton-shimmer h-36 rounded-2xl" />
                </div>
              ) : !stats ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  {th ? `ไม่พบรายการซื้อขายของ ${symbol}` : `No transactions found for ${symbol}`}
                </p>
              ) : (
                <>
                  {/* KPI Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">{th ? 'จำนวนหุ้นคงเหลือ' : 'Shares Held'}</p>
                      <p className="num mt-0.5 text-lg font-bold">
                        {stats.pos ? num(stats.pos.units).toLocaleString(locale, { maximumFractionDigits: 6 }) : '0'}
                      </p>
                      <p className="num text-xs text-muted-foreground">
                        {th ? `ซื้อ ${stats.buys} · ขาย ${stats.sells}` : `${stats.buys} buys · ${stats.sells} sells`}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">{th ? 'ต้นทุนเฉลี่ย' : 'Avg Cost'}</p>
                      <p className="num mt-0.5 text-lg font-bold">
                        {stats.pos ? fmtMoney(num(stats.pos.avgCostCcy), stats.ccySym) : '–'}
                      </p>
                      <p className="num text-xs text-muted-foreground">
                        {stats.pos
                          ? `${th ? 'ราคาล่าสุด' : 'Last'}: ${fmtMoney(num(stats.pos.lastPrice), stats.ccySym)}`
                          : '–'}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">{th ? 'มูลค่าต้นทุนคงเหลือ' : 'Cost Basis'}</p>
                      <p className="num mt-0.5 text-base font-semibold">
                        {fmtMoney(stats.costCcy, stats.ccySym)}
                      </p>
                      {stats.pos && stats.ccy !== 'THB' && (
                        <p className="num text-xs text-muted-foreground">
                          ≈ ฿{num(stats.pos.costBasisTHB).toLocaleString(locale, { maximumFractionDigits: 0 })}
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl border bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">{th ? 'กำไรที่ขายแล้ว (FIFO)' : 'Realized P&L'}</p>
                      <p
                        className={cn(
                          'num mt-0.5 text-base font-semibold',
                          stats.realizedCcy > 0 ? 'text-positive' : stats.realizedCcy < 0 ? 'text-negative' : '',
                        )}
                      >
                        {stats.realizedCcy >= 0 ? '+' : '−'}
                        {fmtMoney(Math.abs(stats.realizedCcy), stats.ccySym)}
                      </p>
                      <p className="num text-xs text-muted-foreground">
                        {th ? 'ปันผลรับสุทธิ' : 'Net Div'}: ${stats.divNet.toFixed(2)}
                      </p>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-start gap-2"
                      onClick={() => {
                        close();
                        navigate(`/tools/simulator?symbol=${encodeURIComponent(symbol)}`);
                      }}
                    >
                      <Calculator className="size-4 text-primary" aria-hidden />
                      {th ? 'จำลองการขาย' : 'Simulate Sell'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-start gap-2"
                      onClick={() => {
                        close();
                        navigate('/tools/rebalance');
                      }}
                    >
                      <Scale className="size-4 text-primary" aria-hidden />
                      {th ? 'ปรับสมดุล DCA' : 'Rebalance'}
                    </Button>
                  </div>

                  {/* Quick Stock Split Manager */}
                  <div className="space-y-2 rounded-2xl border border-border/70 bg-background/50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <SplitIcon className="size-3.5 text-primary" aria-hidden />
                        {th ? `แตกพาร์ / รวมพาร์ (${splits.length})` : `Stock Splits (${splits.length})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSplitOpen((v) => !v)}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        {splitOpen ? (th ? 'ยกเลิก' : 'Cancel') : th ? '+ บันทึกแตกพาร์' : '+ Add Split'}
                      </button>
                    </div>
                    {manualSplits.length > 0 && (
                      <div className="space-y-1">
                        {manualSplits.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs"
                          >
                            <span className="num">
                              {s.date} · <strong>{s.from} → {s.to}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleRemoveSplit(s.id)}
                              aria-label="Remove split"
                              className="text-muted-foreground hover:text-danger"
                            >
                              <Trash2 className="size-3.5" aria-hidden />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {splitOpen && (
                      <div className="space-y-2 border-t pt-2.5">
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <label className="col-span-3 space-y-1">
                            <span className="text-muted-foreground">{th ? 'วันที่มีผลแตกพาร์' : 'Effective Date'}</span>
                            <input
                              type="date"
                              value={splitDate}
                              onChange={(e) => setSplitDate(e.target.value)}
                              className="h-9 w-full rounded-lg border bg-card px-2.5 text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-muted-foreground">{th ? 'จาก (เดิม)' : 'From'}</span>
                            <input
                              type="number"
                              min={1}
                              value={splitFrom}
                              onChange={(e) => setSplitFrom(e.target.value)}
                              className="num h-9 w-full rounded-lg border bg-card px-2.5 text-xs font-semibold"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-muted-foreground">{th ? 'เป็น (ใหม่)' : 'To'}</span>
                            <input
                              type="number"
                              min={1}
                              value={splitTo}
                              onChange={(e) => setSplitTo(e.target.value)}
                              className="num h-9 w-full rounded-lg border bg-card px-2.5 text-xs font-semibold"
                            />
                          </label>
                          <div className="flex items-end">
                            <Button size="sm" className="h-9 w-full text-xs" onClick={() => void handleAddSplit()}>
                              {th ? 'บันทึก' : 'Save'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Trade Journal & Strategy Tags */}
                  <div className="space-y-2.5 rounded-2xl border border-border/70 bg-background/50 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <BookOpen className="size-3.5 text-primary" aria-hidden />
                        {th ? 'บันทึกเหตุผล & แท็กกลยุทธ์' : 'Investment Thesis & Tags'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Tag className="size-3" aria-hidden />
                        {th ? 'บันทึกในเครื่องอัตโนมัติ' : 'Auto-saved locally'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {JOURNAL_TAGS.map((tag) => {
                        const on = entry.tags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={cn(
                              'rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-all active:scale-95',
                              on
                                ? 'border-primary/40 bg-primary/15 text-primary'
                                : 'border-border/70 text-muted-foreground hover:border-foreground/25 hover:text-foreground',
                            )}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      rows={2}
                      value={entry.note}
                      onChange={(e) => saveEntry({ ...entry, note: e.target.value })}
                      onBlur={() => entry.note.trim() && saveEntry(entry, true)}
                      placeholder={
                        th
                          ? `จดเหตุผลที่ซื้อ/ถือ ${symbol} หรือแผนเข้าซื้อรอบหน้า...`
                          : `Write your thesis, entry plan, or notes for ${symbol}...`
                      }
                      className="w-full resize-none rounded-xl border border-border/70 bg-card/80 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                  </div>

                  {/* Recent Trades Timeline */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {th ? `ประวัติรายการทั้งหมด (${stats.sorted.length})` : `Trade History (${stats.sorted.length})`}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          navigate('/transactions');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        {th ? 'ดูหน้าตารางเต็ม' : 'Full table'}
                        <ExternalLink className="size-3" aria-hidden />
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {stats.sorted.slice(0, 40).map((t) => {
                        const isBuy = t.type === 'BUY' || t.type === 'REW';
                        return (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                    isBuy
                                      ? 'bg-positive/15 text-positive'
                                      : 'bg-negative/15 text-negative',
                                  )}
                                >
                                  {t.type}
                                </span>
                                <span className="font-medium">{formatDate(t.tradeDate, locale)}</span>
                              </div>
                              <p className="num mt-0.5 text-muted-foreground">
                                {num(t.units).toLocaleString(locale, { maximumFractionDigits: 6 })} @{' '}
                                {fmtMoney(num(t.effectivePrice), stats.ccySym)}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="num font-semibold">{fmtMoney(num(t.total.ccy), stats.ccySym)}</p>
                              {t.total.thb && t.currency !== 'THB' && (
                                <p className="num text-[11px] text-muted-foreground">
                                  ฿{num(t.total.thb).toLocaleString(locale, { maximumFractionDigits: 0 })}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
