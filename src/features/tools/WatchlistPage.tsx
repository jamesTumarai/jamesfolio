import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, Layers, Pencil, Plus, Search, SlidersHorizontal, Sparkles, Target, Trash2, X } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TickerLogo } from '@/components/TickerLogo';
import { tickerYAxisLabel, useLogoVersion } from '@/lib/tickerLogos';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, shadowTooltip } from '@/features/dashboard/fmt';
import { toast } from '@/components/ui/toast';
import { readPref, writePref } from '@/lib/safeStorage';
import { cn } from '@/lib/cn';

const WATCHLIST_KEY = 'jamesfolio.watchlist.v1';

interface WatchItem {
  id: string;
  symbol: string;
  targetPrice: number;
  refPrice: number;
  currency: 'USD' | 'THB';
  tag: string;
  note: string;
}

const DEFAULT_WATCH: WatchItem[] = [
  { id: 'w1', symbol: 'VOO', targetPrice: 520, refPrice: 550, currency: 'USD', tag: '#Core', note: 'ทยอยเก็บเพิ่มเมื่อย่อลงใกล้เส้นแนวรับ' },
  { id: 'w2', symbol: 'NVDA', targetPrice: 120, refPrice: 138, currency: 'USD', tag: '#Growth', note: 'รอสะสมรอบงบไตรมาสถัดไป' },
  { id: 'w3', symbol: 'MSFT', targetPrice: 400, refPrice: 425, currency: 'USD', tag: '#Quality', note: 'Cloud + AI ระยะยาว' },
];

export function WatchlistPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [items, setItems] = useState<WatchItem[]>(() => readPref<WatchItem[]>(WATCHLIST_KEY, DEFAULT_WATCH));
  const [symbol, setSymbol] = useState('');
  const logoVer = useLogoVersion();
  const [targetPrice, setTargetPrice] = useState('');
  const [refPrice, setRefPrice] = useState('');
  const [newCurrency, setNewCurrency] = useState<'USD' | 'THB'>('USD');
  const [tag, setTag] = useState('#Core');
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<'all' | 'inZone' | 'waiting'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ target: string; ref: string; tag: string; note: string } | null>(null);

  // Customizable import discount & multi-tranche entry ladder
  const [importDiscountPct, setImportDiscountPct] = useState<number>(8);
  const [trancheDrops, setTrancheDrops] = useState<[number, number, number]>([0, 8, 16]);
  const [trancheWeights, setTrancheWeights] = useState<[number, number, number]>([30, 30, 40]);
  const [trancheBudgetTHB, setTrancheBudgetTHB] = useState<number>(30000);
  const [showTranches, setShowTranches] = useState<boolean>(true);

  const save = (next: WatchItem[]) => {
    setItems(next);
    writePref(WATCHLIST_KEY, next);
  };

  const posBySym = useMemo(() => new Map(data.positions.map((p) => [p.symbol, p])), [data.positions]);

  const enriched = useMemo(() => {
    return items.map((w) => {
      const held = posBySym.get(w.symbol);
      const cur = held?.priceCcy ?? w.refPrice;
      // Positive gap = above target (need to drop by X%); Negative/zero = in buy zone!
      const distPct = cur > 0 ? ((cur - w.targetPrice) / cur) * 100 : 0;
      const inZone = cur <= w.targetPrice;
      return { ...w, held, cur, distPct, inZone };
    });
  }, [items, posBySym]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched
      .filter((w) => {
        if (q && !w.symbol.toLowerCase().includes(q) && !w.tag.toLowerCase().includes(q) && !w.note.toLowerCase().includes(q)) {
          return false;
        }
        if (zoneFilter === 'inZone' && !w.inZone) return false;
        if (zoneFilter === 'waiting' && w.inZone) return false;
        return true;
      })
      .sort((a, b) => a.distPct - b.distPct);
  }, [enriched, query, zoneFilter]);

  const summary = useMemo(() => {
    const inZoneCount = enriched.filter((w) => w.inZone).length;
    const closest = [...enriched].sort((a, b) => Math.abs(a.distPct) - Math.abs(b.distPct))[0];
    const avgDist = enriched.length > 0 ? enriched.reduce((s, w) => s + Math.max(0, w.distPct), 0) / enriched.length : 0;
    return { inZoneCount, closest, avgDist };
  }, [enriched]);

  const addItem = () => {
    const sym = symbol.trim().toUpperCase();
    const target = Number(targetPrice);
    if (!sym || !(target > 0)) {
      toast.error(th ? 'กรุณากรอกชื่อหุ้นและราคาเป้าหมาย' : 'Please enter ticker and target price');
      return;
    }
    const existingPos = posBySym.get(sym);
    const ref = Number(refPrice) || existingPos?.priceCcy || target * 1.08;
    const next: WatchItem = {
      id: `w_${Date.now()}`,
      symbol: sym,
      targetPrice: target,
      refPrice: Number(ref.toFixed(2)),
      currency: existingPos ? (existingPos.currency === 'THB' ? 'THB' : 'USD') : newCurrency,
      tag: tag.trim() || '#Core',
      note: note.trim(),
    };
    save([next, ...items]);
    setSymbol('');
    setTargetPrice('');
    setRefPrice('');
    setNote('');
    toast.success(th ? `เพิ่ม ${sym} เข้า Watchlist แล้ว` : `Added ${sym} to Watchlist`);
  };

  const importTopHoldings = () => {
    const existing = new Set(items.map((i) => i.symbol));
    const added: WatchItem[] = [];
    for (const p of data.positions.slice(0, 6)) {
      if (existing.has(p.symbol)) continue;
      added.push({
        id: `wp_${p.symbol}_${Date.now()}`,
        symbol: p.symbol,
        targetPrice: Number((p.priceCcy * (1 - importDiscountPct / 100)).toFixed(2)),
        refPrice: Number(p.priceCcy.toFixed(2)),
        currency: p.currency === 'THB' ? 'THB' : 'USD',
        tag: '#BuyTheDip',
        note: th
          ? `ตั้งเป้ารับเพิ่มเมื่อย่อ -${importDiscountPct}% จากราคาล่าสุด`
          : `Target dip entry at -${importDiscountPct}% from last price`,
      });
    }
    if (added.length === 0) {
      toast.info(th ? 'หุ้นหลักในพอร์ตอยู่ใน Watchlist ครบแล้ว' : 'Top holdings are already in your Watchlist');
      return;
    }
    save([...added, ...items]);
    toast.success(th ? `ดึง ${added.length} หุ้นจากพอร์ตมาตั้งจุดรอซื้อแล้ว` : `Added ${added.length} holdings to Watchlist`);
  };

  const distanceChart = useMemo<ChartOption>(() => {
    const list = [...enriched].sort((a, b) => b.distPct - a.distPct).slice(0, 12);
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) =>
          v <= 0
            ? th
              ? `อยู่ในโซนซื้อ (ต่ำกว่าเป้า ${Math.abs(v).toFixed(1)}%)`
              : `In Buy Zone (${Math.abs(v).toFixed(1)}% below target)`
            : th
              ? `สูงกว่าเป้าอยู่ +${v.toFixed(1)}%`
              : `+${v.toFixed(1)}% above target`,
      },
      grid: { left: 8, right: 48, top: 14, bottom: 20, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${v > 0 ? '+' : ''}${v}%`),
      },
      yAxis: {
        type: 'category',
        data: list.map((w) => w.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          list.map((w) => w.symbol),
          theme.fg,
        ),
        splitLine: { show: false },
      },
      series: [
        {
          name: th ? 'ระยะห่างจากราคาเป้าหมาย (%)' : 'Distance to Target (%)',
          type: 'bar',
          barMaxWidth: 16,
          label: {
            show: true,
            position: 'right',
            color: theme.muted,
            fontSize: 10,
            formatter: (p: { value?: unknown }) => {
              const v = Number(p.value ?? 0);
              return v <= 0 ? (th ? 'ถึงเป้า!' : 'In Zone') : `+${v.toFixed(1)}%`;
            },
          },
          data: list.map((w) => ({
            value: Number(w.distPct.toFixed(1)),
            itemStyle: {
              color: w.inZone ? theme.positive : w.distPct <= 6 ? theme.accent : theme.info,
              borderRadius: w.distPct >= 0 ? [0, 5, 5, 0] : [5, 0, 0, 5],
            },
          })),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enriched, theme, th, logoVer]);

  const startEdit = (w: WatchItem) => {
    setEditingId(w.id);
    setEditDraft({
      target: String(w.targetPrice),
      ref: String(w.refPrice),
      tag: w.tag,
      note: w.note,
    });
  };

  const commitEdit = (id: string) => {
    if (!editDraft) return;
    const tVal = Number(editDraft.target);
    const rVal = Number(editDraft.ref);
    if (!(tVal > 0)) return;
    save(
      items.map((x) =>
        x.id === id
          ? {
              ...x,
              targetPrice: tVal,
              refPrice: rVal > 0 ? rVal : x.refPrice,
              tag: editDraft.tag.trim() || '#Core',
              note: editDraft.note.trim(),
            }
          : x,
      ),
    );
    setEditingId(null);
    setEditDraft(null);
    toast.success(th ? 'อัปเดตเป้าหมายแล้ว' : 'Updated target');
  };

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'Watchlist & โซนราคาเป้าหมาย' : 'Watchlist & Target Buy Zone'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'ติดตามระยะห่างจากราคาเป้าหมาย เทียบส่วนลดรายตัว แก้ไขเป้าได้ทันที และเชื่อมไปบันทึกซื้อจริงได้ในคลิกเดียว'
              : 'Visualize target buy distances, edit targets inline, and jump straight to logging a trade.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 bg-card px-3 text-xs">
            <span className="text-muted-foreground">{th ? 'ส่วนลดดึงพอร์ต' : 'Dip %'}</span>
            <input
              type="number"
              min={1}
              max={60}
              step="1"
              value={importDiscountPct}
              onChange={(e) => setImportDiscountPct(Math.max(1, Math.min(80, Number(e.target.value) || 8)))}
              className="num w-10 bg-transparent text-right font-bold outline-none"
              data-unmasked
            />
            <span className="text-muted-foreground">%</span>
          </div>
          <Button variant="secondary" size="sm" onClick={importTopHoldings}>
            <Sparkles className="size-3.5 text-primary" aria-hidden />
            {th ? `ดึงหุ้นจากพอร์ต (-${importDiscountPct}%)` : `Sync Holdings (-${importDiscountPct}%)`}
          </Button>
        </div>
      </div>

      {/* Multi-Tranche Entry Planner Config */}
      <Disclosure
        variant="editorial"
        title={
          <span className="inline-flex items-center gap-2 text-xs font-semibold">
            <SlidersHorizontal className="size-3.5 text-primary" aria-hidden />
            {th
              ? `แผนทยอยเก็บ 3 ไม้ (ไม้1 −${trancheDrops[0]}% [${trancheWeights[0]}%] · ไม้2 −${trancheDrops[1]}% [${trancheWeights[1]}%] · ไม้3 −${trancheDrops[2]}% [${trancheWeights[2]}%] · งบ ฿${trancheBudgetTHB.toLocaleString()})`
              : `3-Tranche Entry Ladder (−${trancheDrops[0]}% / −${trancheDrops[1]}% / −${trancheDrops[2]}% · Budget ฿${trancheBudgetTHB.toLocaleString()})`}
          </span>
        }
      >
        <div className="grid gap-3 pt-2 text-xs sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-1.5 rounded-xl border border-border/70 bg-background/50 p-2.5">
              <p className="font-semibold text-foreground">{th ? `ไม้ที่ ${i + 1}` : `Tranche ${i + 1}`}</p>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="block text-[10px] text-muted-foreground">{th ? 'ต่ำกว่าเป้า (%)' : 'Below target (%)'}</span>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step="1"
                    value={trancheDrops[i]}
                    onChange={(e) => {
                      const next: [number, number, number] = [...trancheDrops] as [number, number, number];
                      next[i] = Math.max(0, Number(e.target.value) || 0);
                      setTrancheDrops(next);
                    }}
                    className="num h-7 w-full rounded border bg-background px-1.5 font-bold"
                    data-unmasked
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="block text-[10px] text-muted-foreground">{th ? 'สัดส่วนเงิน (%)' : 'Weight (%)'}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="5"
                    value={trancheWeights[i]}
                    onChange={(e) => {
                      const next: [number, number, number] = [...trancheWeights] as [number, number, number];
                      next[i] = Math.max(0, Number(e.target.value) || 0);
                      setTrancheWeights(next);
                    }}
                    className="num h-7 w-full rounded border bg-background px-1.5 font-bold"
                    data-unmasked
                  />
                </label>
              </div>
            </div>
          ))}
          <div className="space-y-1.5 rounded-xl border border-border/70 bg-background/50 p-2.5">
            <p className="font-semibold text-foreground">{th ? 'งบต่อหุ้น 1 ตัว (฿)' : 'Budget / Stock (฿)'}</p>
            <input
              type="number"
              min={0}
              step="any"
              value={trancheBudgetTHB}
              onChange={(e) => setTrancheBudgetTHB(Math.max(0, Number(e.target.value) || 0))}
              className="num h-8 w-full rounded border bg-background px-2 font-bold"
            />
          </div>
          <div className="flex flex-col justify-center gap-1.5 rounded-xl border border-border/70 bg-background/50 p-2.5">
            <button
              type="button"
              onClick={() => setShowTranches((v) => !v)}
              className={cn(
                'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition',
                showTranches ? 'border-primary bg-primary/15 text-primary' : 'border-border/80 text-muted-foreground',
              )}
            >
              <Layers className="size-3.5" />
              {showTranches ? (th ? 'แสดงโซน 3 ไม้ในการ์ด' : 'Showing 3 Tranches') : th ? 'ซ่อนโซน 3 ไม้' : 'Hidden'}
            </button>
          </div>
        </div>
      </Disclosure>

      {/* KPI Strip + Target Distance Bar Chart */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
        <div className="grid grid-cols-2 gap-3">
          <MotionCard delay={0.02} className="p-4">
            <p className="text-xs text-muted-foreground">{th ? 'หุ้นที่ติดตามทั้งหมด' : 'Tracked Tickers'}</p>
            <p className="num mt-1 text-2xl font-extrabold" data-unmasked>
              {enriched.length}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {th ? `ถือในพอร์ตแล้ว ${enriched.filter((w) => w.held).length} ตัว` : `${enriched.filter((w) => w.held).length} held`}
            </p>
          </MotionCard>

          <MotionCard delay={0.05} className="p-4">
            <p className="text-xs text-muted-foreground">{th ? 'อยู่ในโซนเข้าซื้อ' : 'In Buy Zone'}</p>
            <p className="num mt-1 text-2xl font-extrabold text-positive" data-unmasked>
              {summary.inZoneCount}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {summary.inZoneCount > 0 ? (th ? 'พร้อมพิจารณาเก็บเพิ่ม' : 'Ready for review') : th ? 'ยังไม่ถึงราคาเป้า' : 'Waiting for dip'}
            </p>
          </MotionCard>

          <MotionCard delay={0.08} className="p-4">
            <p className="text-xs text-muted-foreground">{th ? 'ใกล้เป้าหมายที่สุด' : 'Closest to Target'}</p>
            <p className="mt-1 text-xl font-extrabold text-primary">{summary.closest?.symbol ?? '–'}</p>
            <p className="num mt-0.5 text-xs text-muted-foreground" data-unmasked>
              {summary.closest
                ? summary.closest.inZone
                  ? th
                    ? 'ถึงโซนซื้อแล้ว!'
                    : 'In Buy Zone!'
                  : `+${summary.closest.distPct.toFixed(1)}%`
                : '–'}
            </p>
          </MotionCard>

          <MotionCard delay={0.11} className="p-4">
            <p className="text-xs text-muted-foreground">{th ? 'ระยะห่างเฉลี่ย' : 'Avg Distance'}</p>
            <p className="num mt-1 text-2xl font-extrabold" data-unmasked>
              +{summary.avgDist.toFixed(1)}%
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{th ? 'เทียบราคาเป้าหมาย' : 'Above target price'}</p>
          </MotionCard>
        </div>

        <MotionCard delay={0.12} className="space-y-2 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {th ? 'กราฟระยะห่างจากโซนเข้าซื้อ (% เทียบเป้า)' : 'Target Buy-Zone Proximity (%)'}
            </h2>
            <span className="text-[11px] text-muted-foreground">{th ? 'เขียว = ถึงเป้า · เหลือง = ใกล้มาก' : 'Green = In Zone'}</span>
          </div>
          {enriched.length > 0 ? (
            <EChart
              option={distanceChart}
              height={195}
              label="Watchlist Distance"
              theme={theme}
              onClick={(p) => {
                if (p.name) openTickerDrawer(p.name);
              }}
            />
          ) : (
            <p className="py-12 text-center text-sm text-muted-foreground">–</p>
          )}
        </MotionCard>
      </div>

      {/* Quick Add Form */}
      <MotionCard delay={0.14} className="space-y-3 p-5">
        <h2 className="text-sm font-semibold">{th ? 'เพิ่มหุ้นเข้า Watchlist' : 'Add Ticker to Watchlist'}</h2>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder={th ? 'ชื่อหุ้น เช่น AAPL' : 'Ticker e.g. AAPL'}
            className="h-10 rounded-xl border bg-background px-3 text-sm font-semibold"
          />
          <div className="flex gap-1.5">
            <input
              type="number"
              step="any"
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              placeholder={th ? `ราคาเป้า (${newCurrency})` : `Target (${newCurrency})`}
              className="num h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm"
            />
            <button
              type="button"
              onClick={() => setNewCurrency((c) => (c === 'USD' ? 'THB' : 'USD'))}
              className="h-10 shrink-0 rounded-xl border bg-muted/50 px-2.5 text-xs font-bold hover:bg-muted"
            >
              {newCurrency}
            </button>
          </div>
          <input
            type="number"
            step="any"
            value={refPrice}
            onChange={(e) => setRefPrice(e.target.value)}
            placeholder={th ? 'ราคาปัจจุบัน (ถ้ามี)' : 'Current Price (opt.)'}
            className="num h-10 rounded-xl border bg-background px-3 text-sm"
          />
          <input
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="#Core / #Growth"
            className="h-10 rounded-xl border bg-background px-3 text-sm"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            placeholder={th ? 'เหตุผล / โน้ตสั้น ๆ' : 'Thesis / short note'}
            className="h-10 rounded-xl border bg-background px-3 text-sm"
          />
          <Button onClick={addItem} className="h-10 rounded-xl">
            <Plus className="size-4" aria-hidden />
            {th ? 'เพิ่มรายการ' : 'Add'}
          </Button>
        </div>
      </MotionCard>

      {/* Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={th ? 'ค้นหาหุ้น หรือ #แท็ก...' : 'Filter symbol or #tag...'}
            className="h-9 w-56 rounded-xl border bg-card pr-3 pl-9 text-xs"
          />
        </div>
        <SegmentedControl
          size="sm"
          value={zoneFilter}
          onChange={setZoneFilter}
          options={[
            { value: 'all', label: th ? `ทั้งหมด (${enriched.length})` : `All (${enriched.length})` },
            { value: 'inZone', label: th ? `ถึงโซนซื้อ (${summary.inZoneCount})` : `In Zone (${summary.inZoneCount})` },
            { value: 'waiting', label: th ? 'รอย่อราคา' : 'Waiting' },
          ]}
        />
      </div>

      {/* Watchlist Cards with inline editing & target gauge */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((w, idx) => {
          const sym = w.currency === 'THB' ? '฿' : '$';
          const isEditing = editingId === w.id && editDraft !== null;
          // Gauge fill: 100% when cur <= target, scales smoothly down as price rises 0..30% above target
          const proximity = w.inZone ? 100 : Math.max(8, Math.round(100 - Math.min(30, w.distPct) * 3));

          return (
            <MotionCard key={w.id} delay={Math.min(0.25, idx * 0.03)} className="flex flex-col justify-between space-y-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <TickerLogo symbol={w.symbol} size="md" />
                    <button
                      type="button"
                      onClick={() => openTickerDrawer(w.symbol)}
                      className="text-lg font-extrabold hover:text-primary hover:underline"
                    >
                      {w.symbol}
                    </button>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {w.tag}
                    </span>
                    {w.held && (
                      <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        {th ? 'ถืออยู่' : 'Held'}
                      </span>
                    )}
                  </div>
                  {!isEditing && (
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {w.note || (th ? 'ยังไม่ได้จดโน้ต' : 'No note yet')}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => startEdit(w)}
                      aria-label="Edit"
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => save(items.filter((x) => x.id !== w.id))}
                    aria-label="Delete"
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-danger"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div className="space-y-2 rounded-xl border bg-background/60 p-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-muted-foreground">{th ? 'เป้าหมาย' : 'Target'}</span>
                      <input
                        type="number"
                        step="any"
                        value={editDraft.target}
                        onChange={(e) => setEditDraft({ ...editDraft, target: e.target.value })}
                        className="num h-8 w-full rounded-lg border bg-background px-2 font-semibold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-muted-foreground">{th ? 'ราคาอ้างอิง' : 'Ref Price'}</span>
                      <input
                        type="number"
                        step="any"
                        value={editDraft.ref}
                        onChange={(e) => setEditDraft({ ...editDraft, ref: e.target.value })}
                        className="num h-8 w-full rounded-lg border bg-background px-2"
                      />
                    </label>
                  </div>
                  <input
                    value={editDraft.tag}
                    onChange={(e) => setEditDraft({ ...editDraft, tag: e.target.value })}
                    className="h-8 w-full rounded-lg border bg-background px-2"
                    placeholder="#Tag"
                  />
                  <input
                    value={editDraft.note}
                    onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                    className="h-8 w-full rounded-lg border bg-background px-2"
                    placeholder={th ? 'โน้ต...' : 'Note...'}
                  />
                  <div className="flex justify-end gap-1.5 pt-1">
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setEditingId(null)}>
                      <X className="size-3.5" />
                    </Button>
                    <Button size="sm" className="h-7 px-2.5 text-xs" onClick={() => commitEdit(w.id)}>
                      <Check className="size-3.5" /> {th ? 'บันทึก' : 'Save'}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/70 bg-background/45 p-3">
                    <div>
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Target className="size-3 text-primary" aria-hidden />
                        {th ? 'ราคาเป้าหมาย' : 'Target Zone'}
                      </span>
                      <p className="num mt-0.5 text-base font-bold text-primary">
                        {sym}
                        {w.targetPrice.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-muted-foreground">{th ? 'ราคาอ้างอิง' : 'Ref Price'}</span>
                      <p className="num mt-0.5 text-base font-semibold">
                        {sym}
                        {w.cur.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  {/* Multi-Tranche 3-Step Entry Strip */}
                  {showTranches && (
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                      {[0, 1, 2].map((ti) => {
                        const px = w.targetPrice * (1 - (trancheDrops[ti] ?? 0) / 100);
                        const wSum = trancheWeights[0] + trancheWeights[1] + trancheWeights[2] || 100;
                        const amt = Math.round((trancheBudgetTHB * (trancheWeights[ti] ?? 0)) / wSum);
                        const hit = w.cur <= px;
                        return (
                          <div
                            key={ti}
                            className={cn(
                              'rounded-lg border px-1.5 py-1.5',
                              hit ? 'border-positive/40 bg-positive/10 text-positive' : 'border-border/60 bg-background/40',
                            )}
                          >
                            <span className="block text-[9px] text-muted-foreground">
                              {th ? `ไม้ ${ti + 1}` : `T${ti + 1}`} ({trancheWeights[ti]}%)
                            </span>
                            <span className="num block font-bold">
                              {sym}
                              {px.toLocaleString(locale, { maximumFractionDigits: 2 })}
                            </span>
                            <span className="num block text-[9px] text-muted-foreground">฿{amt.toLocaleString(locale)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Proximity Gauge */}
                  <div className="space-y-1">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn('h-full rounded-full transition-all', w.inZone ? 'bg-positive' : 'bg-primary/70')}
                        style={{ width: `${proximity}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={cn(
                          'num font-semibold',
                          w.inZone ? 'text-positive' : 'text-muted-foreground',
                        )}
                        data-unmasked
                      >
                        {w.inZone
                          ? th
                            ? 'ถึงโซนเข้าซื้อแล้ว!'
                            : 'In Buy Zone!'
                          : th
                            ? `ห่างจากเป้า +${w.distPct.toFixed(1)}%`
                            : `+${w.distPct.toFixed(1)}% above target`}
                      </span>
                      <Link
                        to="/tools/manual"
                        className="font-medium text-primary hover:underline"
                      >
                        {th ? '+ จดซื้อจริง' : '+ Log Buy'}
                      </Link>
                    </div>
                  </div>
                </>
              )}
            </MotionCard>
          );
        })}
      </div>
    </PageShell>
  );
}
