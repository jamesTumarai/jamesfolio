import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { BookmarkPlus, CheckCircle2, Flame, Plus, RotateCcw, SlidersHorizontal, Sparkles, Trash2, X } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Slider } from '@/components/ui/slider';
import { Disclosure } from '@/components/ui/disclosure';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme, withAlpha } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, tooltipStyle } from '@/features/dashboard/fmt';
import { readPref, writePref } from '@/lib/safeStorage';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';

const GOAL_KEY = 'emidnote.goal.targetTHB';
const MILESTONES_KEY = 'jamesfolio.goals.milestones.v1';
const SCENARIOS_KEY = 'jamesfolio.goals.scenarios.v1';

const PRESETS = [500_000, 1_000_000, 3_000_000, 5_000_000, 10_000_000];
const DEFAULT_MILESTONES = [500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000];

type ChartMode = 'breakdown' | 'scenarios';

interface GoalScenario {
  id: string;
  name: string;
  targetTHB: number;
  startOverride: number | null;
  monthlyDca: number;
  annualBonus: number;
  dcaStepUp: number;
  annualReturn: number;
  bearReturn: number | null;
  bullReturn: number | null;
  inflationRate: number;
  adjustInflation: boolean;
  feeDrag: number;
  swrPct: number;
  yearsHorizon: number;
}

function simulatePath(
  startVal: number,
  monthlyDca: number,
  annualBonus: number,
  annualReturnPct: number,
  stepUpPct: number,
  inflationPct: number,
  feeDragPct: number,
  swrPct: number,
  yearsHorizon: number,
  targetTHB: number,
  milestones: number[],
) {
  const netNominal = annualReturnPct - feeDragPct;
  const realReturn = ((1 + netNominal / 100) / (1 + inflationPct / 100) - 1) * 100;
  const monthlyRate = realReturn / 100 / 12;
  const nowYear = new Date().getFullYear();

  const years: string[] = [String(nowYear)];
  const totalSeries: number[] = [Math.round(startVal)];
  const principalSeries: number[] = [Math.round(startVal)];
  const schedule: { year: number; contrib: number; gain: number; balance: number; swrMonthly: number }[] = [];

  let bal = startVal;
  let contrib = startVal;
  let curMonthly = monthlyDca;
  let curBonus = annualBonus;
  let monthsToGoal: number | null = startVal >= targetTHB ? 0 : null;
  const milestoneYear = new Map<number, number | null>();
  for (const ms of milestones) milestoneYear.set(ms, startVal >= ms ? nowYear : null);

  const horizonMonths = Math.max(12, Math.round(yearsHorizon) * 12);
  const maxMonths = Math.max(horizonMonths, 600);
  let yrContrib = 0;
  let yrStartBal = startVal;

  for (let m = 1; m <= maxMonths; m++) {
    if (m > 1 && (m - 1) % 12 === 0 && stepUpPct !== 0) {
      curMonthly = Math.max(0, curMonthly * (1 + stepUpPct / 100));
      curBonus = Math.max(0, curBonus * (1 + stepUpPct / 100));
    }
    const bonusThisMonth = m % 12 === 0 ? curBonus : 0;
    bal = Math.max(0, bal * (1 + monthlyRate) + curMonthly + bonusThisMonth);
    contrib += curMonthly + bonusThisMonth;
    yrContrib += curMonthly + bonusThisMonth;

    if (monthsToGoal === null && bal >= targetTHB) monthsToGoal = m;
    for (const ms of milestones) {
      if (milestoneYear.get(ms) === null && bal >= ms) {
        milestoneYear.set(ms, nowYear + Math.ceil(m / 12));
      }
    }

    if (m % 12 === 0 && m <= horizonMonths) {
      const yr = nowYear + m / 12;
      years.push(String(yr));
      totalSeries.push(Math.round(bal));
      principalSeries.push(Math.round(contrib));
      schedule.push({
        year: yr,
        contrib: Math.round(yrContrib),
        gain: Math.round(bal - yrStartBal - yrContrib),
        balance: Math.round(bal),
        swrMonthly: Math.round((bal * (swrPct / 100)) / 12),
      });
      yrStartBal = bal;
      yrContrib = 0;
    }
  }

  return { years, totalSeries, principalSeries, monthsToGoal, milestoneYear, schedule, realReturn };
}

export function GoalsPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [targetTHB, setTargetTHB] = useState<number>(() => readPref<number>(GOAL_KEY, 3_000_000));
  const [startOverride, setStartOverride] = useState<number | null>(null);
  const [monthlyDcaOverride, setMonthlyDcaOverride] = useState<number | null>(null);
  const [annualBonus, setAnnualBonus] = useState<number>(0);
  const [annualReturn, setAnnualReturn] = useState<number>(8);
  const [bearOverride, setBearOverride] = useState<number | null>(null);
  const [bullOverride, setBullOverride] = useState<number | null>(null);
  const [dcaStepUp, setDcaStepUp] = useState<number>(5);
  const [yearsHorizon, setYearsHorizon] = useState<number>(15);
  const [adjustInflation, setAdjustInflation] = useState<boolean>(false);
  const [inflationRate, setInflationRate] = useState<number>(2.5);
  const [feeDrag, setFeeDrag] = useState<number>(0);
  const [swrPct, setSwrPct] = useState<number>(4);
  const [chartMode, setChartMode] = useState<ChartMode>('breakdown');

  const [milestones, setMilestones] = useState<number[]>(() =>
    readPref<number[]>(MILESTONES_KEY, DEFAULT_MILESTONES),
  );
  const [newMilestone, setNewMilestone] = useState('');

  const [scenarios, setScenarios] = useState<GoalScenario[]>(() => readPref<GoalScenario[]>(SCENARIOS_KEY, []));
  const [scenarioName, setScenarioName] = useState('');

  const monthlyDca =
    monthlyDcaOverride ?? (data.avgMonthlyDcaTHB > 0 ? Math.round(data.avgMonthlyDcaTHB / 500) * 500 : 15_000);
  const currentVal = startOverride ?? data.totalValueTHB;
  const progressPct = targetTHB > 0 ? Math.min(100, (currentVal / targetTHB) * 100) : 0;
  const inflationPct = adjustInflation ? inflationRate : 0;

  const bearRate = bearOverride ?? Math.max(-20, Number((annualReturn - 3).toFixed(2)));
  const bullRate = bullOverride ?? Number((annualReturn + 3).toFixed(2));

  const projection = useMemo(() => {
    const base = simulatePath(
      currentVal,
      monthlyDca,
      annualBonus,
      annualReturn,
      dcaStepUp,
      inflationPct,
      feeDrag,
      swrPct,
      yearsHorizon,
      targetTHB,
      milestones,
    );
    const conservative = simulatePath(
      currentVal,
      monthlyDca,
      annualBonus,
      bearRate,
      dcaStepUp,
      inflationPct,
      feeDrag,
      swrPct,
      yearsHorizon,
      targetTHB,
      milestones,
    );
    const optimistic = simulatePath(
      currentVal,
      monthlyDca,
      annualBonus,
      bullRate,
      dcaStepUp,
      inflationPct,
      feeDrag,
      swrPct,
      yearsHorizon,
      targetTHB,
      milestones,
    );
    const endBal = base.totalSeries.at(-1) ?? currentVal;
    const endPrincipal = base.principalSeries.at(-1) ?? currentVal;
    const passiveMonthlyAtGoal = (targetTHB * (swrPct / 100)) / 12;
    return { base, conservative, optimistic, endBal, endPrincipal, passiveMonthlyAtGoal };
  }, [
    currentVal,
    monthlyDca,
    annualBonus,
    annualReturn,
    bearRate,
    bullRate,
    dcaStepUp,
    inflationPct,
    feeDrag,
    swrPct,
    yearsHorizon,
    targetTHB,
    milestones,
  ]);

  const chartOpt = useMemo<ChartOption>(() => {
    const { base, conservative, optimistic } = projection;
    if (chartMode === 'scenarios') {
      return {
        tooltip: {
          ...tooltipStyle(theme),
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: theme.border, type: 'dashed' } },
          formatter: (params: unknown) => {
            const list = Array.isArray(params) ? (params as { axisValueLabel?: string; dataIndex?: number }[]) : [];
            const idx = list[0]?.dataIndex ?? 0;
            const yr = list[0]?.axisValueLabel ?? '';
            return [
              `<strong>${th ? `ปี ${Number(yr) + 543}` : yr}</strong>`,
              `${th ? `เชิงรุก (${bullRate}%)` : `Optimistic (${bullRate}%)`}: <b style="color:${theme.positive}">฿${money(optimistic.totalSeries[idx] ?? 0, locale, 0)}</b>`,
              `${th ? `กรณีฐาน (${annualReturn}%)` : `Base (${annualReturn}%)`}: <b style="color:${theme.primary}">฿${money(base.totalSeries[idx] ?? 0, locale, 0)}</b>`,
              `${th ? `ระมัดระวัง (${bearRate}%)` : `Conservative (${bearRate}%)`}: <b>฿${money(conservative.totalSeries[idx] ?? 0, locale, 0)}</b>`,
            ].join('<br/>');
          },
        },
        legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
        grid: { left: 10, right: 20, top: 38, bottom: 24, containLabel: true },
        xAxis: {
          type: 'category',
          data: base.years,
          boundaryGap: false,
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: string) => (th ? String(Number(v) + 543) : v)),
        },
        yAxis: {
          type: 'value',
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
        },
        series: [
          {
            name: th ? `เชิงรุก (${bullRate}%)` : `Optimistic (${bullRate}%)`,
            type: 'line',
            smooth: true,
            symbol: 'none',
            data: optimistic.totalSeries,
            lineStyle: { width: 2, type: 'dashed', color: theme.positive },
            itemStyle: { color: theme.positive },
          },
          {
            name: th ? `กรณีฐาน (${annualReturn}%)` : `Base (${annualReturn}%)`,
            type: 'line',
            smooth: true,
            symbol: 'circle',
            symbolSize: 5,
            showSymbol: false,
            data: base.totalSeries,
            lineStyle: { width: 3, color: theme.primary },
            itemStyle: { color: theme.primary },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  { offset: 0, color: withAlpha(theme.primary, 0.22) },
                  { offset: 1, color: withAlpha(theme.primary, 0.02) },
                ],
              },
            },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: theme.accent, type: 'dashed', width: 1.5 },
              label: {
                formatter: `${th ? 'เป้า' : 'Goal'} ฿${compact(targetTHB, locale)}`,
                color: theme.fg,
                backgroundColor: theme.card,
                padding: [2, 6],
                borderRadius: 4,
              },
              data: [{ yAxis: targetTHB }],
            },
          },
          {
            name: th ? `ระมัดระวัง (${bearRate}%)` : `Conservative (${bearRate}%)`,
            type: 'line',
            smooth: true,
            symbol: 'none',
            data: conservative.totalSeries,
            lineStyle: { width: 2, type: 'dotted', color: theme.muted },
            itemStyle: { color: theme.muted },
          },
        ],
      };
    }

    return {
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: theme.border, type: 'dashed' } },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? (params as { axisValueLabel?: string; dataIndex?: number }[]) : [];
          const idx = list[0]?.dataIndex ?? 0;
          const yr = list[0]?.axisValueLabel ?? '';
          const tot = base.totalSeries[idx] ?? 0;
          const pri = base.principalSeries[idx] ?? 0;
          const gain = Math.max(0, tot - pri);
          return [
            `<strong>${th ? `ปี ${Number(yr) + 543}` : yr}</strong>`,
            `${th ? 'มูลค่าพอร์ต' : 'Portfolio'}: <b style="color:${theme.primary}">฿${money(tot, locale, 0)}</b>`,
            `${th ? 'เงินต้นสะสม' : 'Principal'}: <b>฿${money(pri, locale, 0)}</b>`,
            `${th ? 'ดอกเบี้ยทบต้น' : 'Compounding Gain'}: <b style="color:${theme.positive}">+฿${money(gain, locale, 0)}</b>`,
          ].join('<br/>');
        },
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 20, top: 38, bottom: 24, containLabel: true },
      xAxis: {
        type: 'category',
        data: base.years,
        boundaryGap: false,
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: string) => (th ? String(Number(v) + 543) : v)),
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'มูลค่าพอร์ตคาดการณ์' : 'Projected Portfolio',
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 5,
          showSymbol: false,
          data: base.totalSeries,
          lineStyle: { width: 3, color: theme.primary },
          itemStyle: { color: theme.primary },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: withAlpha(theme.primary, 0.27) },
                { offset: 1, color: withAlpha(theme.primary, 0.03) },
              ],
            },
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: theme.accent, type: 'dashed', width: 1.5 },
            label: {
              formatter: `${th ? 'เป้า' : 'Goal'} ฿${compact(targetTHB, locale)}`,
              color: theme.fg,
              backgroundColor: theme.card,
              padding: [2, 6],
              borderRadius: 4,
            },
            data: [{ yAxis: targetTHB }],
          },
        },
        {
          name: th ? 'เงินต้นสะสม' : 'Total Principal',
          type: 'line',
          smooth: true,
          symbol: 'none',
          data: base.principalSeries,
          lineStyle: { width: 2, type: 'dashed', color: theme.muted },
          itemStyle: { color: theme.muted },
        },
      ],
    };
  }, [projection, chartMode, annualReturn, bearRate, bullRate, targetTHB, theme, locale, th]);

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const etaLabel = useMemo(() => {
    const m = projection.base.monthsToGoal;
    if (m === 0) return th ? 'ถึงเป้าหมายแล้ว!' : 'Goal reached!';
    if (m === null) return th ? 'มากกว่า 50 ปี' : '> 50 years';
    const yrs = Math.floor(m / 12);
    const rem = m % 12;
    if (yrs === 0) return th ? `${rem} เดือน` : `${rem} mos`;
    return th ? `${yrs} ปี ${rem > 0 ? `${rem} เดือน` : ''}` : `${yrs}y ${rem > 0 ? `${rem}m` : ''}`;
  }, [projection.base.monthsToGoal, th]);

  const ringR = 52;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - progressPct / 100);
  const gainRatio =
    projection.endBal > 0 ? Math.max(0, ((projection.endBal - projection.endPrincipal) / projection.endBal) * 100) : 0;

  const addMilestone = () => {
    const val = Number(newMilestone.replace(/,/g, ''));
    if (!(val > 0)) return;
    if (milestones.includes(val)) {
      setNewMilestone('');
      return;
    }
    const next = [...milestones, val].sort((a, b) => a - b);
    setMilestones(next);
    writePref(MILESTONES_KEY, next);
    setNewMilestone('');
  };

  const removeMilestone = (ms: number) => {
    const next = milestones.filter((x) => x !== ms);
    setMilestones(next);
    writePref(MILESTONES_KEY, next);
  };

  const saveScenario = () => {
    const name = scenarioName.trim() || `${th ? 'แผน' : 'Plan'} ${scenarios.length + 1}`;
    const entry: GoalScenario = {
      id: `gs_${Date.now()}`,
      name,
      targetTHB,
      startOverride,
      monthlyDca,
      annualBonus,
      dcaStepUp,
      annualReturn,
      bearReturn: bearOverride,
      bullReturn: bullOverride,
      inflationRate,
      adjustInflation,
      feeDrag,
      swrPct,
      yearsHorizon,
    };
    const next = [entry, ...scenarios];
    setScenarios(next);
    writePref(SCENARIOS_KEY, next);
    setScenarioName('');
    toast.success(th ? `บันทึกสมมติฐาน "${name}" แล้ว` : `Saved scenario "${name}"`);
  };

  const loadScenario = (sc: GoalScenario) => {
    setTargetTHB(sc.targetTHB);
    writePref(GOAL_KEY, sc.targetTHB);
    setStartOverride(sc.startOverride);
    setMonthlyDcaOverride(sc.monthlyDca);
    setAnnualBonus(sc.annualBonus);
    setDcaStepUp(sc.dcaStepUp);
    setAnnualReturn(sc.annualReturn);
    setBearOverride(sc.bearReturn);
    setBullOverride(sc.bullReturn);
    setInflationRate(sc.inflationRate);
    setAdjustInflation(sc.adjustInflation);
    setFeeDrag(sc.feeDrag);
    setSwrPct(sc.swrPct);
    setYearsHorizon(sc.yearsHorizon);
    toast.success(th ? `โหลดแผน "${sc.name}" แล้ว` : `Loaded "${sc.name}"`);
  };

  const deleteScenario = (id: string) => {
    const next = scenarios.filter((s) => s.id !== id);
    setScenarios(next);
    writePref(SCENARIOS_KEY, next);
  };

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'เป้าหมายพอร์ต & จำลองดอกเบี้ยทบต้น' : 'Goal & Compounding Simulator'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'คลิกที่ตัวเลขบนทุกสไลเดอร์เพื่อพิมพ์ค่าเองได้อิสระ ปรับเงินเฟ้อ กฎถอนเงิน โบนัสรายปี และบันทึกแผนเทียบได้'
              : 'Tap any slider badge to type exact decimals, tune inflation, SWR, bonus contributions, and save scenarios.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAdjustInflation((v) => !v)}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors',
              adjustInflation
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border/80 text-muted-foreground hover:border-foreground/25 hover:text-foreground',
            )}
          >
            <span className={cn('size-2 rounded-full', adjustInflation ? 'bg-primary' : 'bg-muted-foreground/50')} />
            {th ? `หักเงินเฟ้อ ${inflationRate}%/ปี` : `Inflation -${inflationRate}%/yr`}
          </button>
          {adjustInflation && (
            <div className="inline-flex h-9 items-center gap-1 rounded-full border border-primary/40 bg-background px-2.5 text-xs">
              <span className="text-muted-foreground">{th ? 'เงินเฟ้อ' : 'CPI'}</span>
              <input
                type="number"
                step="0.1"
                value={inflationRate}
                onChange={(e) => setInflationRate(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                className="num w-12 bg-transparent text-right font-bold outline-none"
                data-unmasked
              />
              <span className="text-muted-foreground">%</span>
            </div>
          )}
        </div>
      </div>

      {/* Saved Scenarios Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border/75 bg-card/70 p-1 pl-3">
          <input
            type="text"
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && saveScenario()}
            placeholder={th ? 'ตั้งชื่อสมมติฐาน (เช่น เกษียณอายุ 45)' : 'Scenario name (e.g. Retire at 45)'}
            className="h-7 w-48 bg-transparent text-xs outline-none sm:w-56"
          />
          <button
            type="button"
            onClick={saveScenario}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:brightness-110"
          >
            <BookmarkPlus className="size-3.5" aria-hidden />
            {th ? 'บันทึกแผน' : 'Save'}
          </button>
        </div>
        {scenarios.map((sc) => (
          <span
            key={sc.id}
            className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-card px-2.5 py-1 text-xs"
          >
            <button type="button" onClick={() => loadScenario(sc)} className="font-medium hover:text-primary">
              {sc.name}
            </button>
            <button
              type="button"
              onClick={() => deleteScenario(sc.id)}
              aria-label={`Delete ${sc.name}`}
              className="rounded-full p-0.5 text-muted-foreground hover:text-negative"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)]">
        {/* Progress Ring & Fine-Grained Controls */}
        <div className="space-y-4">
          <MotionCard delay={0.04} className="flex items-center gap-5 p-5">
            <div className="relative flex size-32 shrink-0 items-center justify-center">
              <svg viewBox="0 0 124 124" className="size-full -rotate-90">
                <circle cx="62" cy="62" r={ringR} fill="none" stroke="var(--muted)" strokeWidth="9" />
                <motion.circle
                  cx="62"
                  cy="62"
                  r={ringR}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  initial={{ strokeDashoffset: ringC }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>
              <div className="absolute text-center">
                <p className="num text-xl font-extrabold" data-unmasked>
                  {progressPct.toFixed(1)}%
                </p>
                <p className="text-[10px] text-muted-foreground">{th ? 'ถึงเป้า' : 'done'}</p>
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{th ? 'คาดว่าจะถึงเป้าในอีก' : 'Estimated Time to Goal'}</p>
              <p className="text-2xl font-extrabold text-primary">{etaLabel}</p>
              <p className="num text-xs text-muted-foreground">
                {fmtTHB(currentVal)} / {fmtTHB(targetTHB)}
              </p>
              <p className="inline-flex items-center gap-1 pt-1 text-xs text-muted-foreground">
                <Sparkles className="size-3.5 text-accent" aria-hidden />
                {th
                  ? `กฎ ${swrPct}% ที่เป้า ≈ ${fmtTHB(projection.passiveMonthlyAtGoal)}/เดือน`
                  : `${swrPct}% SWR at goal ≈ ${fmtTHB(projection.passiveMonthlyAtGoal)}/mo`}
              </p>
            </div>
          </MotionCard>

          <MotionCard delay={0.08} className="space-y-4 p-5">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                {th ? 'เป้าหมายพอร์ต (บาท)' : 'Target Portfolio (THB)'}
              </label>
              <input
                type="number"
                min={1000}
                step="any"
                value={targetTHB}
                onChange={(e) => {
                  const v = Math.max(0, Number(e.target.value) || 0);
                  setTargetTHB(v);
                  writePref(GOAL_KEY, v);
                }}
                className="num h-11 w-full rounded-xl border bg-background px-3.5 text-base font-bold"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setTargetTHB(p);
                      writePref(GOAL_KEY, p);
                    }}
                    className={cn(
                      'num rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                      targetTHB === p ? 'border-primary bg-primary/15 font-semibold text-primary' : 'border-border/75 hover:bg-muted',
                    )}
                  >
                    {p >= 1_000_000 ? `${p / 1_000_000}M` : `${p / 1000}K`}
                  </button>
                ))}
              </div>
            </div>

            <Slider
              value={monthlyDca}
              min={0}
              max={150000}
              step={1000}
              inputMin={0}
              prefix="฿"
              onChange={setMonthlyDcaOverride}
              label={th ? 'ลงทุนเพิ่มต่อเดือน (DCA)' : 'Monthly DCA'}
            />

            <Slider
              value={dcaStepUp}
              min={0}
              max={15}
              step={0.5}
              inputMin={-50}
              inputMax={100}
              signed
              suffix={`%/${th ? 'ปี' : 'yr'}`}
              onChange={setDcaStepUp}
              label={th ? 'เพิ่มยอด DCA ขึ้นทุกปี (Step-Up)' : 'Annual DCA Step-Up'}
            />

            <Slider
              value={annualReturn}
              min={1}
              max={20}
              step={0.25}
              inputMin={-50}
              inputMax={100}
              suffix={`%/${th ? 'ปี' : 'yr'}`}
              onChange={setAnnualReturn}
              label={th ? 'ผลตอบแทนคาดหวังต่อปี (กรณีฐาน)' : 'Expected Annual Return (Base)'}
            />

            <Slider
              value={yearsHorizon}
              min={3}
              max={35}
              step={1}
              inputMin={1}
              inputMax={60}
              suffix={th ? ' ปี' : ' yrs'}
              onChange={(v) => setYearsHorizon(Math.max(1, Math.round(v)))}
              label={th ? 'ระยะเวลาจำลองบนกราฟ' : 'Projection Horizon'}
            />

            {/* Pro Assumptions Drawer */}
            <Disclosure
              variant="editorial"
              title={
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <SlidersHorizontal className="size-3.5 text-primary" aria-hidden />
                  {th ? 'ปรับสมมติฐานละเอียด (เงินตั้งต้น, โบนัส, กฎถอนเงิน, 3 กรณี)' : 'Advanced Assumptions (Start, Bonus, SWR, 3 Bands)'}
                </span>
              }
              className="border-b-0 pt-1"
            >
              <div className="space-y-3 pt-2 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{th ? 'เงินตั้งต้น (฿)' : 'Starting Capital (฿)'}</span>
                      {startOverride !== null && (
                        <button
                          type="button"
                          onClick={() => setStartOverride(null)}
                          className="inline-flex items-center gap-0.5 text-[10px] text-primary hover:underline"
                        >
                          <RotateCcw className="size-2.5" />
                          {th ? 'ใช้พอร์ตจริง' : 'Actual'}
                        </button>
                      )}
                    </span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={Math.round(currentVal)}
                      onChange={(e) => setStartOverride(Math.max(0, Number(e.target.value) || 0))}
                      className="num h-9 w-full rounded-lg border bg-background px-2.5 font-semibold"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] text-muted-foreground">
                      {th ? 'โบนัส/เติมก้อนรายปี (฿)' : 'Annual Lump-Sum Bonus (฿)'}
                    </span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={annualBonus}
                      onChange={(e) => setAnnualBonus(Math.max(0, Number(e.target.value) || 0))}
                      className="num h-9 w-full rounded-lg border bg-background px-2.5 font-semibold"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="block text-[11px] text-muted-foreground">
                      {th ? 'กฎถอนเงิน SWR (%/ปี)' : 'Safe Withdrawal Rate (%/yr)'}
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      min={0.5}
                      max={20}
                      value={swrPct}
                      onChange={(e) => setSwrPct(Math.max(0.1, Number(e.target.value) || 4))}
                      className="num h-9 w-full rounded-lg border bg-background px-2.5 font-semibold"
                      data-unmasked
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] text-muted-foreground">
                      {th ? 'ค่าธรรมเนียม / Tax Drag (%/ปี)' : 'Fee / Tax Drag (%/yr)'}
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      max={15}
                      value={feeDrag}
                      onChange={(e) => setFeeDrag(Math.max(0, Number(e.target.value) || 0))}
                      className="num h-9 w-full rounded-lg border bg-background px-2.5 font-semibold"
                      data-unmasked
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="block text-[11px] text-muted-foreground">
                      {th ? 'กรณีระมัดระวัง Bear (%/ปี)' : 'Conservative Bear (%/yr)'}
                    </span>
                    <input
                      type="number"
                      step="0.25"
                      value={bearRate}
                      onChange={(e) => setBearOverride(Number(e.target.value))}
                      className="num h-9 w-full rounded-lg border bg-background px-2.5 font-semibold"
                      data-unmasked
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] text-muted-foreground">
                      {th ? 'กรณีเชิงรุก Bull (%/ปี)' : 'Optimistic Bull (%/yr)'}
                    </span>
                    <input
                      type="number"
                      step="0.25"
                      value={bullRate}
                      onChange={(e) => setBullOverride(Number(e.target.value))}
                      className="num h-9 w-full rounded-lg border bg-background px-2.5 font-semibold"
                      data-unmasked
                    />
                  </label>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {th
                    ? `ผลตอบแทนแท้จริงสุทธิ (หลังหักค่าธรรมเนียม/เงินเฟ้อ): ${projection.base.realReturn.toFixed(2)}%/ปี`
                    : `Effective real return (after fees & inflation): ${projection.base.realReturn.toFixed(2)}%/yr`}
                </p>
              </div>
            </Disclosure>
          </MotionCard>
        </div>

        {/* Chart & Summary */}
        <MotionCard delay={0.12} className="flex flex-col justify-between space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">
                {th ? `เส้นทางการเติบโต ${yearsHorizon} ปี` : `${yearsHorizon}-Year Growth Projection`}
              </h2>
              {data.dcaStreakMonths > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                  <Flame className="size-3 text-accent" aria-hidden />
                  {th ? `DCA ${data.dcaStreakMonths} ด.` : `${data.dcaStreakMonths}m streak`}
                </span>
              )}
            </div>
            <SegmentedControl
              size="sm"
              value={chartMode}
              onChange={setChartMode}
              options={[
                { value: 'breakdown', label: th ? 'เงินต้น vs ทบต้น' : 'Principal vs Gain' },
                { value: 'scenarios', label: th ? 'เทียบ 3 สถานการณ์' : '3 Scenarios' },
              ]}
            />
          </div>

          <AnimatedSwitch viewKey={`${chartMode}-${adjustInflation}-${inflationRate}`}>
            <EChart option={chartOpt} height={340} label="Compounding Projection" theme={theme} />
          </AnimatedSwitch>

          <div className="grid grid-cols-3 gap-3 border-t border-border/60 pt-4 text-center">
            <div>
              <p className="text-xs text-muted-foreground">{th ? `พอร์ตในอีก ${yearsHorizon} ปี` : `In ${yearsHorizon} yrs`}</p>
              <p className="num mt-0.5 text-lg font-extrabold text-primary">{fmtTHB(projection.endBal)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{th ? 'เงินต้นทั้งหมด' : 'Total Principal'}</p>
              <p className="num mt-0.5 text-lg font-bold">{fmtTHB(projection.endPrincipal)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{th ? 'พลังดอกเบี้ยทบต้น' : 'Compounding Gain'}</p>
              <p className="num mt-0.5 text-lg font-extrabold text-positive">
                +{fmtTHB(Math.max(0, projection.endBal - projection.endPrincipal))}
              </p>
              <p className="num text-[11px] text-muted-foreground" data-unmasked>
                ({gainRatio.toFixed(0)}% {th ? 'ของพอร์ต' : 'of final'})
              </p>
            </div>
          </div>
        </MotionCard>
      </div>

      {/* Editable Wealth Milestone Ladder */}
      <MotionCard delay={0.15} className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">{th ? 'บันไดเป้าหมายความมั่งคั่ง (Wealth Milestones)' : 'Wealth Milestone Ladder'}</h2>
            <span className="text-xs text-muted-foreground">
              {th ? `เพิ่ม/ลบหมุดเป้าหมายเองได้ · คำนวณรายได้ด้วยกฎ ${swrPct}%` : `Custom milestones · monthly income at ${swrPct}% SWR`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              step="any"
              min={10000}
              value={newMilestone}
              onChange={(e) => setNewMilestone(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addMilestone()}
              placeholder={th ? 'เพิ่มเป้า (เช่น 15000000)' : 'Add target (THB)'}
              className="num h-8 w-40 rounded-lg border bg-background px-2.5 text-xs"
            />
            <button
              type="button"
              onClick={addMilestone}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-muted/40 px-2.5 text-xs font-semibold hover:border-primary/50 hover:text-primary"
            >
              <Plus className="size-3.5" />
              {th ? 'เพิ่ม' : 'Add'}
            </button>
          </div>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {milestones.map((ms) => {
            const reached = currentVal >= ms;
            const yr = projection.base.milestoneYear.get(ms);
            const swr = Math.round((ms * (swrPct / 100)) / 12);
            return (
              <div
                key={ms}
                className={cn(
                  'group relative rounded-2xl border p-3.5 transition-colors',
                  reached ? 'border-positive/40 bg-positive/8' : 'border-border/75 bg-background/40',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="num text-base font-extrabold">
                    ฿{compact(ms, locale)}
                  </span>
                  <div className="flex items-center gap-1">
                    {reached ? (
                      <CheckCircle2 className="size-4 text-positive" aria-hidden />
                    ) : (
                      <span className="num rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {yr ? (th ? `ปี ${yr + 543}` : yr) : '> 50y'}
                      </span>
                    )}
                    {milestones.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMilestone(ms)}
                        aria-label={`Remove ${ms}`}
                        className="rounded p-0.5 text-muted-foreground/50 opacity-0 transition group-hover:opacity-100 hover:text-negative"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="num mt-1.5 text-[11px] text-muted-foreground">
                  {th ? `${swrPct}% SWR ≈ ฿${swr.toLocaleString()}/ด.` : `${swrPct}% SWR ≈ ฿${swr.toLocaleString()}/mo`}
                </p>
              </div>
            );
          })}
        </div>
      </MotionCard>

      {/* Collapsible Year-by-Year Schedule */}
      <Disclosure
        variant="editorial"
        title={th ? `ตารางคาดการณ์รายปี (${yearsHorizon} ปี)` : `Year-by-Year Compounding Schedule (${yearsHorizon} yrs)`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 font-medium">{th ? 'ปี' : 'Year'}</th>
                <th className="py-2 text-right font-medium">{th ? 'เติมเพิ่มในปี' : 'Annual DCA'}</th>
                <th className="py-2 text-right font-medium">{th ? 'ผลตอบแทนในปี' : 'Annual Gain'}</th>
                <th className="py-2 text-right font-medium">{th ? 'มูลค่าสิ้นปี' : 'Ending Balance'}</th>
                <th className="py-2 text-right font-medium">{th ? `รายได้ ${swrPct}%/เดือน` : `${swrPct}% SWR / mo`}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {projection.base.schedule.map((row) => (
                <tr key={row.year} className="hover:bg-muted/25">
                  <td className="num py-2 font-semibold">{th ? row.year + 543 : row.year}</td>
                  <td className="num py-2 text-right text-muted-foreground">+{fmtTHB(row.contrib)}</td>
                  <td className="num py-2 text-right text-positive">+{fmtTHB(row.gain)}</td>
                  <td className="num py-2 text-right font-bold">{fmtTHB(row.balance)}</td>
                  <td className="num py-2 text-right text-muted-foreground">{fmtTHB(row.swrMonthly)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Disclosure>
    </PageShell>
  );
}
