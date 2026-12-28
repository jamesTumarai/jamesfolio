import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { OptionModeControl } from '@/components/OptionModeControl';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import { tickerXAxisLabel, tickerYAxisLabel, useLogoVersion } from '@/lib/tickerLogos';
import { Button } from '@/components/ui/button';
import { EChart } from '@/features/dashboard/charts/EChart';
import { buildCleanDonut } from '@/features/dashboard/charts/donut';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip } from '@/features/dashboard/fmt';
import { toast } from '@/components/ui/toast';
import { readPref, writePref } from '@/lib/safeStorage';
import { cn } from '@/lib/cn';

const TARGETS_KEY = 'emidnote.rebalance.targets';
const BUDGET_KEY = 'emidnote.rebalance.budget';

type Mode = 'buy-only' | 'full';
type SideVisual = 'drift' | 'afterDonut';

export function RebalancePage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();
  const logoVer = useLogoVersion();

  const [savedTargets, setSavedTargets] = useState<Record<string, number>>(() =>
    readPref<Record<string, number>>(TARGETS_KEY, {}),
  );
  const [budgetTHB, setBudgetTHB] = useState<number>(() => readPref<number>(BUDGET_KEY, 10000));
  const [mode, setMode] = useState<Mode>('buy-only');
  const [sideVisual, setSideVisual] = useState<SideVisual>('drift');
  const [customTicker, setCustomTicker] = useState('');

  const targets = useMemo(() => {
    if (Object.keys(savedTargets).length > 0) return savedTargets;
    const init: Record<string, number> = {};
    for (const p of data.positions) init[p.symbol] = Math.round(p.weight * 10) / 10;
    return init;
  }, [savedTargets, data.positions]);

  const persistTargets = (next: Record<string, number>) => {
    setSavedTargets(next);
    writePref(TARGETS_KEY, next);
  };

  const allSymbols = useMemo(() => {
    const set = new Set<string>(data.positions.map((p) => p.symbol));
    for (const k of Object.keys(targets)) set.add(k);
    return [...set];
  }, [data.positions, targets]);

  const totalTargetPct = useMemo(
    () => allSymbols.reduce((s, sym) => s + (targets[sym] ?? 0), 0),
    [allSymbols, targets],
  );

  const rows = useMemo(() => {
    const posMap = new Map(data.positions.map((p) => [p.symbol, p]));
    const currentTotal = data.totalValueTHB;
    const futureTotal = currentTotal + Math.max(0, budgetTHB);
    const normFactor = totalTargetPct > 0 ? 100 / totalTargetPct : 0;

    const base = allSymbols.map((sym) => {
      const p = posMap.get(sym);
      const curVal = p?.valueTHB ?? 0;
      const curPct = currentTotal > 0 ? (curVal / currentTotal) * 100 : 0;
      const targetPct = (targets[sym] ?? 0) * normFactor;
      const targetVal = futureTotal * (targetPct / 100);
      const rawDelta = targetVal - curVal;
      const driftPct = curPct - targetPct;
      return {
        symbol: sym,
        isCustom: !p,
        curVal,
        curPct,
        rawTargetPct: targets[sym] ?? 0,
        targetPct,
        targetVal,
        rawDelta,
        driftPct,
        priceCcy: p?.priceCcy ?? 0,
        currency: p?.currency ?? 'USD',
      };
    });

    if (mode === 'full') {
      return base
        .map((r) => ({
          ...r,
          actionTHB: r.rawDelta,
          afterVal: r.curVal + r.rawDelta,
          afterPct: futureTotal > 0 ? ((r.curVal + r.rawDelta) / futureTotal) * 100 : 0,
        }))
        .sort((a, b) => Math.abs(b.actionTHB) - Math.abs(a.actionTHB));
    }

    const positiveSum = base.reduce((s, r) => s + Math.max(0, r.rawDelta), 0);
    return base
      .map((r) => {
        const buy =
          budgetTHB > 0 && positiveSum > 0 && r.rawDelta > 0 ? (r.rawDelta / positiveSum) * budgetTHB : 0;
        return {
          ...r,
          actionTHB: buy,
          afterVal: r.curVal + buy,
          afterPct: futureTotal > 0 ? ((r.curVal + buy) / futureTotal) * 100 : 0,
        };
      })
      .sort((a, b) => b.actionTHB - a.actionTHB || b.curVal - a.curVal);
  }, [allSymbols, data.positions, data.totalValueTHB, budgetTHB, targets, totalTargetPct, mode]);

  const applyPreset = (kind: 'equal' | 'current' | 'top5' | 'normalize') => {
    if (kind === 'normalize') {
      if (totalTargetPct <= 0) return;
      const next: Record<string, number> = {};
      for (const sym of allSymbols) {
        next[sym] = Math.round(((targets[sym] ?? 0) / totalTargetPct) * 1000) / 10;
      }
      persistTargets(next);
      toast.success(th ? 'ปรับสัดส่วนรวมเป็น 100% เรียบร้อย' : 'Normalized weights to 100%');
      return;
    }
    if (data.positions.length === 0) return;
    const next: Record<string, number> = {};
    if (kind === 'equal') {
      const each = Math.round((100 / data.positions.length) * 10) / 10;
      for (const p of data.positions) next[p.symbol] = each;
    } else if (kind === 'current') {
      for (const p of data.positions) next[p.symbol] = Math.round(p.weight * 10) / 10;
    } else {
      const top = data.positions.slice(0, 5);
      const each = Math.round((100 / top.length) * 10) / 10;
      for (const p of top) next[p.symbol] = each;
    }
    persistTargets(next);
    toast.success(th ? 'อัปเดตสัดส่วนเป้าหมายแล้ว' : 'Target weights updated');
  };

  const addCustom = () => {
    const sym = customTicker.trim().toUpperCase();
    if (!sym) return;
    if (targets[sym] !== undefined) {
      toast.info(th ? `${sym} อยู่ในรายการแล้ว` : `${sym} is already listed`);
      return;
    }
    persistTargets({ ...targets, [sym]: 10 });
    setCustomTicker('');
    toast.success(th ? `เพิ่ม ${sym} ในแผน DCA แล้ว` : `Added ${sym} to plan`);
  };

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const copyShoppingList = async () => {
    const actions = rows.filter((r) => Math.abs(r.actionTHB) > 50);
    if (actions.length === 0) {
      toast.info(th ? 'ไม่มีรายการซื้อ/ขายที่ต้องทำในรอบนี้' : 'No actions needed');
      return;
    }
    const header = th
      ? `แผน DCA รอบนี้ (งบ ${fmtTHB(budgetTHB)})`
      : `DCA Rebalance Plan (Budget ${fmtTHB(budgetTHB)})`;
    const lines = actions.map((r) => {
      const verb = r.actionTHB > 0 ? (th ? 'ซื้อ' : 'BUY') : th ? 'ลด' : 'TRIM';
      const usd = data.latestFx > 0 ? ` (~$${(Math.abs(r.actionTHB) / data.latestFx).toFixed(1)})` : '';
      return `• ${verb} ${r.symbol}: ${fmtTHB(Math.abs(r.actionTHB))}${r.currency !== 'THB' ? usd : ''} (${r.curPct.toFixed(1)}% → ${r.afterPct.toFixed(1)}%)`;
    });
    try {
      await navigator.clipboard.writeText([header, ...lines].join('\n'));
      toast.success(th ? 'คัดลอกโพยคำสั่งซื้อ DCA แล้ว!' : 'Copied DCA shopping list!');
    } catch {
      toast.error(th ? 'ไม่สามารถคัดลอกได้' : 'Clipboard unavailable');
    }
  };

  const compareChart = useMemo<ChartOption>(() => {
    const top = rows.slice(0, 10);
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${v.toFixed(1)}%`,
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 16, top: 34, bottom: 28, containLabel: true },
      xAxis: {
        type: 'category',
        data: top.map((r) => r.symbol),
        ...axisStyle(theme),
        axisLabel: tickerXAxisLabel(
          top.map((r) => r.symbol),
          theme.fg,
        ),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${v}%`),
      },
      series: [
        {
          name: th ? 'สัดส่วนปัจจุบัน' : 'Current %',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { color: theme.muted, borderRadius: [4, 4, 0, 0] },
          data: top.map((r) => Number(r.curPct.toFixed(1))),
        },
        {
          name: th ? 'หลังปรับ DCA' : 'After DCA %',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { color: theme.primary, borderRadius: [4, 4, 0, 0] },
          data: top.map((r) => Number(r.afterPct.toFixed(1))),
        },
        {
          name: th ? 'เป้าหมาย' : 'Target %',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { color: theme.accent, borderRadius: [4, 4, 0, 0] },
          data: top.map((r) => Number(r.targetPct.toFixed(1))),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, theme, th, logoVer]);

  const sideChart = useMemo<ChartOption>(() => {
    if (sideVisual === 'afterDonut') {
      const top = rows.filter((r) => r.afterVal > 0).slice(0, 6);
      const rest = rows.filter((r) => r.afterVal > 0).slice(6).reduce((s, r) => s + r.afterVal, 0);
      const pieData = [
        ...top.map((r) => ({ name: r.symbol, value: Math.round(r.afterVal) })),
        ...(rest > 0 ? [{ name: th ? 'อื่นๆ' : 'Others', value: Math.round(rest) }] : []),
      ];
      return buildCleanDonut({
        data: pieData,
        theme,
        centerText: `฿${compact(data.totalValueTHB + budgetTHB, locale)}`,
        centerSubtext: th ? 'หลังเติม DCA' : 'After DCA',
        formatValue: (v) => `฿${money(v, locale, 0)}`,
        tickerLogos: true,
        compact: true,
      });
    }

    const drifted = [...rows]
      .filter((r) => Math.abs(r.driftPct) >= 0.2)
      .sort((a, b) => a.driftPct - b.driftPct)
      .slice(0, 10);
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}% (${v >= 0 ? (th ? 'เกินเป้า' : 'Over') : th ? 'ต่ำกว่าเป้า' : 'Under'})`,
      },
      grid: { left: 8, right: 44, top: 14, bottom: 22, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${v > 0 ? '+' : ''}${v}%`),
      },
      yAxis: {
        type: 'category',
        data: drifted.map((r) => r.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          drifted.map((r) => r.symbol),
          theme.fg,
        ),
        splitLine: { show: false },
      },
      series: [
        {
          name: th ? 'ส่วนต่างจากเป้า (%)' : 'Drift vs Target (%)',
          type: 'bar',
          barMaxWidth: 16,
          label: {
            show: true,
            position: 'right',
            color: theme.muted,
            fontSize: 10,
            formatter: (p: { value?: unknown }) => {
              const v = Number(p.value ?? 0);
              return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
            },
          },
          data: drifted.map((r) => ({
            value: Number(r.driftPct.toFixed(1)),
            itemStyle: {
              color: r.driftPct > 0 ? theme.accent : theme.primary,
              borderRadius: r.driftPct >= 0 ? [0, 5, 5, 0] : [5, 0, 0, 5],
            },
          })),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideVisual, rows, data.totalValueTHB, budgetTHB, theme, th, locale, logoVer]);

  const buysCount = rows.filter((r) => r.actionTHB > 50).length;
  const hasDrift = rows.some((r) => Math.abs(r.driftPct) >= 0.2);

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'ปรับสมดุลพอร์ต & คำนวณยอด DCA' : 'DCA & Portfolio Rebalancer'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'ตั้งสัดส่วนเป้าหมายรายตัว ดูกราฟความเบี่ยงเบน (Drift) และสร้างโพยคำสั่งซื้อ DCA รอบนี้ได้ทันที'
              : 'Set target allocation weights, visualize allocation drift, and copy exact DCA buy orders.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.hasOptions && <OptionModeControl />}
          <Button variant="secondary" size="sm" onClick={() => applyPreset('equal')}>
            <Sparkles className="size-3.5" aria-hidden />
            {th ? 'แบ่งเท่ากัน' : 'Equal Weight'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => applyPreset('top5')}>
            {th ? 'เน้น Top 5' : 'Focus Top 5'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => applyPreset('current')}>
            <RotateCcw className="size-3.5" aria-hidden />
            {th ? 'ตามพอร์ตจริง' : 'Match Current'}
          </Button>
          <Button size="sm" onClick={() => void copyShoppingList()}>
            <Copy className="size-3.5" aria-hidden />
            {th ? `คัดลอกโพย (${buysCount})` : `Copy Orders (${buysCount})`}
          </Button>
        </div>
      </div>

      {/* Controls Bento */}
      <div className="grid gap-4 md:grid-cols-3">
        <MotionCard delay={0.03} className="space-y-2 p-5">
          <label className="block text-xs font-medium text-muted-foreground">
            {th ? 'งบลงทุนรอบนี้ (บาท / THB)' : 'New DCA Budget (THB)'}
          </label>
          <input
            type="number"
            min={0}
            step={1000}
            value={budgetTHB}
            onChange={(e) => {
              const val = Math.max(0, Number(e.target.value) || 0);
              setBudgetTHB(val);
              writePref(BUDGET_KEY, val);
            }}
            className="num h-11 w-full rounded-xl border bg-background px-3.5 text-lg font-bold"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {[5000, 10000, 20000, 50000, 100000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => {
                  setBudgetTHB(amt);
                  writePref(BUDGET_KEY, amt);
                }}
                className={cn(
                  'num rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                  budgetTHB === amt ? 'border-primary bg-primary/15 font-semibold text-primary' : 'border-border/75 hover:bg-muted',
                )}
              >
                ฿{(amt / 1000).toFixed(0)}k
              </button>
            ))}
          </div>
        </MotionCard>

        <MotionCard delay={0.06} className="space-y-2.5 p-5">
          <p className="text-xs font-medium text-muted-foreground">{th ? 'โหมดการปรับสมดุล' : 'Rebalance Mode'}</p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'buy-only' as const,
                  title: th ? 'ซื้อเพิ่มอย่างเดียว' : 'Buy-Only DCA',
                  sub: th ? 'ไม่ต้องขาย ลดภาษี' : 'No selling, tax friendly',
                },
                {
                  id: 'full' as const,
                  title: th ? 'ปรับเต็มรูปแบบ' : 'Full Rebalance',
                  sub: th ? 'ซื้อตัวต่ำ + ลดตัวเกิน' : 'Buy under & trim over',
                },
              ] as const
            ).map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={cn(
                    'relative rounded-xl border px-3 py-2.5 text-left text-xs transition-colors',
                    active
                      ? 'border-primary/80 text-foreground'
                      : 'border-border/75 text-muted-foreground hover:bg-muted',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="rebalance-mode-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-primary/12"
                    />
                  )}
                  <span className="relative z-10 block font-semibold">{opt.title}</span>
                  <span className="relative z-10 mt-0.5 block text-[11px] opacity-80">{opt.sub}</span>
                </button>
              );
            })}
          </div>
        </MotionCard>

        <MotionCard delay={0.09} className="flex flex-col justify-between space-y-2 p-5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{th ? 'มูลค่าพอร์ตปัจจุบัน' : 'Current Portfolio'}</span>
            <span className="num font-semibold text-foreground">{fmtTHB(data.totalValueTHB)}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{th ? 'มูลค่าหลังเติมเงิน' : 'After New DCA'}</span>
            <span className="num font-bold text-primary">{fmtTHB(data.totalValueTHB + budgetTHB)}</span>
          </div>
          <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs">
            <span className="text-muted-foreground">{th ? 'ผลรวมสัดส่วนเป้าหมาย' : 'Target Total'}</span>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'num rounded-full px-2.5 py-0.5 font-bold',
                  Math.abs(totalTargetPct - 100) < 0.2 ? 'bg-positive/15 text-positive' : 'bg-warn/20 text-foreground',
                )}
                data-unmasked
              >
                {totalTargetPct.toFixed(1)}%
              </span>
              {Math.abs(totalTargetPct - 100) >= 0.2 && (
                <button
                  type="button"
                  onClick={() => applyPreset('normalize')}
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  {th ? 'ปรับเป็น 100%' : 'Normalize'}
                </button>
              )}
            </div>
          </div>
        </MotionCard>
      </div>

      {/* Dual Visual Analytics Studio */}
      {!data.loading && rows.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <MotionCard delay={0.1} className="space-y-2 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {th ? 'เทียบสัดส่วน: ปัจจุบัน vs หลังเติม DCA vs เป้าหมาย (%)' : 'Allocation: Current vs After DCA vs Target (%)'}
              </h2>
              <span className="text-[11px] text-muted-foreground">Top 10</span>
            </div>
            <EChart
              option={compareChart}
              height={265}
              label="Rebalance Comparison"
              theme={theme}
              onClick={(p) => {
                if (p.name) openTickerDrawer(p.name);
              }}
            />
          </MotionCard>

          <MotionCard delay={0.12} className="space-y-2 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {sideVisual === 'drift'
                  ? th
                    ? 'ความเบี่ยงเบนจากเป้า (Drift %)'
                    : 'Allocation Drift (%)'
                  : th
                    ? 'สัดส่วนพอร์ตหลังเติม DCA'
                    : 'Post-DCA Target Donut'}
              </h2>
              <SegmentedControl
                size="sm"
                value={sideVisual}
                onChange={setSideVisual}
                options={[
                  { value: 'drift', label: 'Drift %' },
                  { value: 'afterDonut', label: th ? 'โดนัทหลังปรับ' : 'After Donut' },
                ]}
              />
            </div>
            {sideVisual === 'drift' && !hasDrift ? (
              <div className="flex h-[265px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/70 bg-muted/15 px-6 text-center">
                <span className="inline-flex size-10 items-center justify-center rounded-full border border-positive/30 bg-positive/10 text-positive">
                  <Check className="size-5" />
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    {th ? 'พอร์ตตรงตามสัดส่วนเป้าหมายแล้ว' : 'Portfolio is aligned with target'}
                  </p>
                  <p className="max-w-xs text-xs text-muted-foreground">
                    {th
                      ? 'ลองเลื่อนแถบเป้าหมายด้านล่าง หรือกดปุ่มลัดเพื่อดูกราฟความเบี่ยงเบน (Drift %)'
                      : 'Adjust any target weight below or try a preset to inspect allocation drift.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => applyPreset('equal')}
                    className="rounded-lg border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition hover:bg-muted"
                  >
                    {th ? 'ลองแบ่งเท่ากัน' : 'Try Equal Weight'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideVisual('afterDonut')}
                    className="rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition hover:bg-primary/15"
                  >
                    {th ? 'ดูโดนัทหลังปรับ' : 'View After Donut'}
                  </button>
                </div>
              </div>
            ) : (
              <AnimatedSwitch viewKey={sideVisual}>
                <EChart
                  option={sideChart}
                  height={265}
                  label="Rebalance Drift"
                  theme={theme}
                  onClick={(p) => {
                    if (p.name && p.name !== 'อื่นๆ' && p.name !== 'Others') openTickerDrawer(p.name);
                  }}
                />
              </AnimatedSwitch>
            )}
          </MotionCard>
        </div>
      )}

      {/* Add new custom ticker */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={customTicker}
          onChange={(e) => setCustomTicker(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && addCustom()}
          placeholder={th ? 'เพิ่มหุ้นใหม่เข้าแผน เช่น VOO, QQQM...' : 'Add target ticker e.g. VOO, QQQM...'}
          className="h-10 w-64 rounded-xl border bg-card px-3 text-sm"
        />
        <Button size="sm" variant="secondary" onClick={addCustom}>
          <Plus className="size-4" aria-hidden />
          {th ? 'เพิ่มเข้าแผน' : 'Add Ticker'}
        </Button>
      </div>

      {/* Allocation Table with inline weight slider */}
      <MotionCard delay={0.14} className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/35 text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">{th ? 'หุ้น' : 'Ticker'}</th>
                <th className="px-4 py-3 font-medium">{th ? 'มูลค่าปัจจุบัน' : 'Current Value'}</th>
                <th className="px-4 py-3 font-medium">{th ? 'สัดส่วนจริง vs เป้าหมาย' : 'Actual vs Target'}</th>
                <th className="w-48 px-4 py-3 font-medium">{th ? 'ปรับเป้าหมาย (%)' : 'Target Weight (%)'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'คำแนะนำรอบนี้' : 'Action (THB / USD)'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'หลังปรับ' : 'After'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((r) => {
                const isBuy = r.actionTHB > 50;
                const isSell = r.actionTHB < -50;
                const usdAmt = data.latestFx > 0 ? r.actionTHB / data.latestFx : 0;
                return (
                  <tr key={r.symbol} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <TickerLogo symbol={r.symbol} size="sm" />
                        <button
                          type="button"
                          onClick={() => openTickerDrawer(r.symbol)}
                          className="font-semibold text-foreground hover:text-primary hover:underline"
                        >
                          {formatOptionLabel(r.symbol, true)}
                        </button>
                        {r.isCustom && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...targets };
                              delete next[r.symbol];
                              persistTargets(next);
                            }}
                            className="text-muted-foreground hover:text-danger"
                            aria-label="Remove"
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="num px-4 py-3">{fmtTHB(r.curVal)}</td>
                    <td className="px-4 py-3">
                      <div className="min-w-[140px] space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="num text-muted-foreground" data-unmasked>
                            {r.curPct.toFixed(1)}%
                          </span>
                          <span className="num font-medium text-primary" data-unmasked>
                            → {r.targetPct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="relative h-2 overflow-hidden rounded-full bg-muted">
                          <motion.div
                            layout
                            className="absolute inset-y-0 left-0 rounded-full bg-primary/75"
                            style={{ width: `${Math.min(100, r.curPct)}%` }}
                          />
                          <div
                            className="absolute inset-y-0 w-0.5 bg-foreground"
                            style={{ left: `${Math.min(99, r.targetPct)}%` }}
                            title={`Target: ${r.targetPct.toFixed(1)}%`}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0}
                          max={50}
                          step={0.5}
                          value={Math.min(50, r.rawTargetPct)}
                          aria-label={`${r.symbol} target %`}
                          onChange={(e) => {
                            persistTargets({ ...targets, [r.symbol]: Number(e.target.value) });
                          }}
                          className="h-1.5 w-20 accent-primary"
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={r.rawTargetPct}
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            persistTargets({ ...targets, [r.symbol]: v });
                          }}
                          className="num h-8 w-16 rounded-lg border bg-background px-2 text-xs font-semibold"
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isBuy ? (
                        <div>
                          <span className="num inline-flex items-center rounded-lg bg-positive/15 px-2.5 py-1 text-xs font-semibold text-positive">
                            {th ? 'ซื้อ' : 'BUY'} {fmtTHB(r.actionTHB)}
                          </span>
                          {r.currency !== 'THB' && (
                            <p className="num mt-0.5 text-[11px] text-muted-foreground">
                              ≈ ${usdAmt.toLocaleString(locale, { maximumFractionDigits: 1 })}
                            </p>
                          )}
                        </div>
                      ) : isSell ? (
                        <span className="num inline-flex items-center rounded-lg bg-negative/15 px-2.5 py-1 text-xs font-semibold text-negative">
                          {th ? 'ลด' : 'TRIM'} {fmtTHB(Math.abs(r.actionTHB))}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">{th ? 'ถือไว้' : 'Hold'}</span>
                      )}
                    </td>
                    <td className="num px-4 py-3 text-right text-xs text-muted-foreground" data-unmasked>
                      {r.afterPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </MotionCard>
    </PageShell>
  );
}
