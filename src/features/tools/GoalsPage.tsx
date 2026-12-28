import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Flame, Sparkles } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Slider } from '@/components/ui/slider';
import { Disclosure } from '@/components/ui/disclosure';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, tooltipStyle } from '@/features/dashboard/fmt';
import { readPref, writePref } from '@/lib/safeStorage';
import { cn } from '@/lib/cn';

const GOAL_KEY = 'emidnote.goal.targetTHB';
const PRESETS = [500_000, 1_000_000, 3_000_000, 5_000_000, 10_000_000];
const MILESTONES = [500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000];

type ChartMode = 'breakdown' | 'scenarios';

function simulatePath(
  startVal: number,
  monthlyDca: number,
  annualReturnPct: number,
  stepUpPct: number,
  inflationPct: number,
  yearsHorizon: number,
  targetTHB: number,
) {
  const realReturn = ((1 + annualReturnPct / 100) / (1 + inflationPct / 100) - 1) * 100;
  const monthlyRate = realReturn / 100 / 12;
  const nowYear = new Date().getFullYear();

  const years: string[] = [String(nowYear)];
  const totalSeries: number[] = [Math.round(startVal)];
  const principalSeries: number[] = [Math.round(startVal)];
  const schedule: { year: number; contrib: number; gain: number; balance: number; swrMonthly: number }[] = [];

  let bal = startVal;
  let contrib = startVal;
  let curMonthly = monthlyDca;
  let monthsToGoal: number | null = startVal >= targetTHB ? 0 : null;
  const milestoneYear = new Map<number, number | null>();
  for (const ms of MILESTONES) milestoneYear.set(ms, startVal >= ms ? nowYear : null);

  const maxMonths = Math.max(yearsHorizon * 12, 360);
  let yrContrib = 0;
  let yrStartBal = startVal;

  for (let m = 1; m <= maxMonths; m++) {
    if (m > 1 && (m - 1) % 12 === 0 && stepUpPct > 0) {
      curMonthly = curMonthly * (1 + stepUpPct / 100);
    }
    bal = bal * (1 + monthlyRate) + curMonthly;
    contrib += curMonthly;
    yrContrib += curMonthly;

    if (monthsToGoal === null && bal >= targetTHB) monthsToGoal = m;
    for (const ms of MILESTONES) {
      if (milestoneYear.get(ms) === null && bal >= ms) {
        milestoneYear.set(ms, nowYear + Math.ceil(m / 12));
      }
    }

    if (m % 12 === 0 && m <= yearsHorizon * 12) {
      const yr = nowYear + m / 12;
      years.push(String(yr));
      totalSeries.push(Math.round(bal));
      principalSeries.push(Math.round(contrib));
      schedule.push({
        year: yr,
        contrib: Math.round(yrContrib),
        gain: Math.round(bal - yrStartBal - yrContrib),
        balance: Math.round(bal),
        swrMonthly: Math.round((bal * 0.04) / 12),
      });
      yrStartBal = bal;
      yrContrib = 0;
    }
  }

  return { years, totalSeries, principalSeries, monthsToGoal, milestoneYear, schedule };
}

export function GoalsPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [targetTHB, setTargetTHB] = useState<number>(() => readPref<number>(GOAL_KEY, 3_000_000));
  const [monthlyDcaOverride, setMonthlyDcaOverride] = useState<number | null>(null);
  const [annualReturn, setAnnualReturn] = useState<number>(8);
  const [dcaStepUp, setDcaStepUp] = useState<number>(5);
  const [yearsHorizon, setYearsHorizon] = useState<number>(15);
  const [adjustInflation, setAdjustInflation] = useState<boolean>(false);
  const [chartMode, setChartMode] = useState<ChartMode>('breakdown');

  const monthlyDca =
    monthlyDcaOverride ?? (data.avgMonthlyDcaTHB > 0 ? Math.round(data.avgMonthlyDcaTHB / 500) * 500 : 15_000);

  const currentVal = data.totalValueTHB;
  const progressPct = targetTHB > 0 ? Math.min(100, (currentVal / targetTHB) * 100) : 0;
  const inflationPct = adjustInflation ? 2.5 : 0;

  const projection = useMemo(() => {
    const base = simulatePath(currentVal, monthlyDca, annualReturn, dcaStepUp, inflationPct, yearsHorizon, targetTHB);
    const conservative = simulatePath(
      currentVal,
      monthlyDca,
      Math.max(2, annualReturn - 3),
      dcaStepUp,
      inflationPct,
      yearsHorizon,
      targetTHB,
    );
    const optimistic = simulatePath(
      currentVal,
      monthlyDca,
      Math.min(20, annualReturn + 3),
      dcaStepUp,
      inflationPct,
      yearsHorizon,
      targetTHB,
    );
    const endBal = base.totalSeries.at(-1) ?? currentVal;
    const endPrincipal = base.principalSeries.at(-1) ?? currentVal;
    const passiveMonthly4Pct = (targetTHB * 0.04) / 12;
    return { base, conservative, optimistic, endBal, endPrincipal, passiveMonthly4Pct };
  }, [currentVal, monthlyDca, annualReturn, dcaStepUp, inflationPct, yearsHorizon, targetTHB]);

  const chartOpt = useMemo<ChartOption>(() => {
    const { base, conservative, optimistic } = projection;
    if (chartMode === 'scenarios') {
      const lowRate = Math.max(2, annualReturn - 3);
      const highRate = Math.min(20, annualReturn + 3);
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
              `${th ? `เชิงรุก (${highRate}%)` : `Optimistic (${highRate}%)`}: <b style="color:${theme.positive}">฿${money(optimistic.totalSeries[idx] ?? 0, locale, 0)}</b>`,
              `${th ? `กรณีฐาน (${annualReturn}%)` : `Base (${annualReturn}%)`}: <b style="color:${theme.primary}">฿${money(base.totalSeries[idx] ?? 0, locale, 0)}</b>`,
              `${th ? `ระมัดระวัง (${lowRate}%)` : `Conservative (${lowRate}%)`}: <b>฿${money(conservative.totalSeries[idx] ?? 0, locale, 0)}</b>`,
            ].join('<br/>');
          },
        },
        legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
        grid: { left: 10, right: 20, top: 38, bottom: 24, containLabel: true },
        xAxis: {
          type: 'category',
          data: base.years,
          ...axisStyle(theme),
          splitLine: { show: false },
          axisLabel: axisLabelFmt(theme, (y: string) => (th ? String(Number(y) + 543) : y)),
        },
        yAxis: {
          type: 'value',
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
        },
        series: [
          {
            name: th ? `เชิงรุก (${highRate}%)` : `Optimistic (${highRate}%)`,
            type: 'line',
            smooth: true,
            symbol: 'none',
            itemStyle: { color: theme.positive },
            lineStyle: { width: 2, type: 'dashed', color: theme.positive },
            data: optimistic.totalSeries,
          },
          {
            name: th ? `กรณีฐาน (${annualReturn}%)` : `Base (${annualReturn}%)`,
            type: 'line',
            smooth: true,
            symbol: 'none',
            itemStyle: { color: theme.primary },
            lineStyle: { width: 3, color: theme.primary },
            areaStyle: { opacity: 0.14, color: theme.primary },
            data: base.totalSeries,
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: theme.accent, type: 'dashed', width: 1.8 },
              label: {
                position: 'insideEndTop',
                color: theme.accent,
                fontSize: 11,
                formatter: () => `${th ? 'เป้า' : 'Goal'} ฿${compact(targetTHB, locale)}`,
              },
              data: [{ yAxis: targetTHB }],
            },
          },
          {
            name: th ? `ระมัดระวัง (${lowRate}%)` : `Conservative (${lowRate}%)`,
            type: 'line',
            smooth: true,
            symbol: 'none',
            itemStyle: { color: theme.muted },
            lineStyle: { width: 2, color: theme.muted },
            data: conservative.totalSeries,
          },
        ],
      };
    }

    const gainSeries = base.totalSeries.map((tot, i) => Math.max(0, tot - (base.principalSeries[i] ?? 0)));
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
          const prin = base.principalSeries[idx] ?? 0;
          const gain = Math.max(0, tot - prin);
          const pctGain = tot > 0 ? ((gain / tot) * 100).toFixed(0) : '0';
          return [
            `<strong>${th ? `ปี ${Number(yr) + 543}` : yr}</strong>`,
            `${th ? 'มูลค่ารวม' : 'Total'}: <b>฿${money(tot, locale, 0)}</b>`,
            `${th ? 'เงินต้นสะสม' : 'Principal'}: ฿${money(prin, locale, 0)}`,
            `${th ? 'ดอกเบี้ยทบต้น' : 'Compounding'}: <span style="color:${theme.positive}">+฿${money(gain, locale, 0)} (${pctGain}%)</span>`,
          ].join('<br/>');
        },
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 20, top: 38, bottom: 24, containLabel: true },
      xAxis: {
        type: 'category',
        data: base.years,
        ...axisStyle(theme),
        splitLine: { show: false },
        axisLabel: axisLabelFmt(theme, (y: string) => (th ? String(Number(y) + 543) : y)),
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'เงินต้นสะสม' : 'Contributed Principal',
          type: 'line',
          stack: 'wealth',
          smooth: true,
          symbol: 'none',
          itemStyle: { color: theme.info },
          lineStyle: { width: 2, color: theme.info },
          areaStyle: { opacity: 0.22, color: theme.info },
          data: base.principalSeries,
        },
        {
          name: th ? 'ผลตอบแทนทบต้น' : 'Compounding Gain',
          type: 'line',
          stack: 'wealth',
          smooth: true,
          symbol: 'none',
          itemStyle: { color: theme.primary },
          lineStyle: { width: 2.5, color: theme.primary },
          areaStyle: { opacity: 0.28, color: theme.primary },
          data: gainSeries,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: theme.accent, type: 'dashed', width: 1.8 },
            label: {
              position: 'insideEndTop',
              color: theme.accent,
              fontSize: 11,
              formatter: () => `${th ? 'เป้า' : 'Goal'} ฿${compact(targetTHB, locale)}`,
            },
            data: [{ yAxis: targetTHB }],
          },
        },
      ],
    };
  }, [chartMode, projection, annualReturn, targetTHB, th, theme, locale]);

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const ringR = 52;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - progressPct / 100);

  const etaLabel = (() => {
    const m = projection.base.monthsToGoal;
    if (m === 0) return th ? 'ถึงเป้าหมายแล้ว!' : 'Goal reached!';
    if (m === null) return th ? 'มากกว่า 30 ปี' : '> 30 years';
    const y = Math.floor(m / 12);
    const mo = m % 12;
    if (th) return y > 0 ? `${y} ปี ${mo} เดือน` : `${mo} เดือน`;
    return y > 0 ? `${y}y ${mo}m` : `${mo}m`;
  })();

  const gainRatio =
    projection.endBal > 0 ? Math.max(0, ((projection.endBal - projection.endPrincipal) / projection.endBal) * 100) : 0;

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'เป้าหมายพอร์ต & จำลองดอกเบี้ยทบต้น' : 'Goal & Compounding Simulator'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'วางแผนเป้าหมายความมั่งคั่ง เทียบ 3 สถานการณ์ผลตอบแทน ปรับเพิ่มยอด DCA รายปี และหักเงินเฟ้อได้'
              : 'Project long-term compounding across 3 return bands with annual DCA step-ups and inflation adjustment.'}
          </p>
        </div>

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
          {th ? 'หักเงินเฟ้อ 2.5%/ปี (มูลค่าแท้จริง)' : 'Inflation-Adjusted (-2.5%/yr)'}
        </button>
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
                  ? `กฎ 4% ที่เป้า ≈ ${fmtTHB(projection.passiveMonthly4Pct)}/เดือน`
                  : `4% SWR at goal ≈ ${fmtTHB(projection.passiveMonthly4Pct)}/mo`}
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
                min={10000}
                step={100000}
                value={targetTHB}
                onChange={(e) => {
                  const v = Math.max(10000, Number(e.target.value) || 0);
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
              onChange={setMonthlyDcaOverride}
              label={th ? 'ลงทุนเพิ่มต่อเดือน (DCA)' : 'Monthly DCA'}
              valueLabel={fmtTHB(monthlyDca)}
            />

            <Slider
              value={dcaStepUp}
              min={0}
              max={15}
              step={1}
              onChange={setDcaStepUp}
              label={th ? 'เพิ่มยอด DCA ขึ้นทุกปี (Step-Up)' : 'Annual DCA Step-Up'}
              valueLabel={`+${dcaStepUp}% / ${th ? 'ปี' : 'yr'}`}
            />

            <Slider
              value={annualReturn}
              min={1}
              max={18}
              step={0.5}
              onChange={setAnnualReturn}
              label={th ? 'ผลตอบแทนคาดหวังต่อปี' : 'Expected Annual Return'}
              valueLabel={`${annualReturn}% / ${th ? 'ปี' : 'yr'}`}
            />

            <Slider
              value={yearsHorizon}
              min={3}
              max={30}
              step={1}
              onChange={setYearsHorizon}
              label={th ? 'ระยะเวลาจำลองบนกราฟ' : 'Projection Horizon'}
              valueLabel={`${yearsHorizon} ${th ? 'ปี' : 'yrs'}`}
            />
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

          <AnimatedSwitch viewKey={`${chartMode}-${adjustInflation}`}>
            <EChart
              option={chartOpt}
              height={340}
              label="Compounding Projection"
              theme={theme}
            />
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

      {/* Wealth Milestone Ladder */}
      <MotionCard delay={0.15} className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{th ? 'บันไดเป้าหมายความมั่งคั่ง (Wealth Milestones)' : 'Wealth Milestone Ladder'}</h2>
          <span className="text-xs text-muted-foreground">
            {th ? 'คำนวณจากยอด DCA + Step-Up + ผลตอบแทนที่ตั้งไว้' : 'Estimated year & 4% monthly income per milestone'}
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {MILESTONES.map((ms) => {
            const reached = currentVal >= ms;
            const yr = projection.base.milestoneYear.get(ms);
            const swr = Math.round((ms * 0.04) / 12);
            return (
              <div
                key={ms}
                className={cn(
                  'rounded-2xl border p-3.5 transition-colors',
                  reached ? 'border-positive/40 bg-positive/8' : 'border-border/75 bg-background/40',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="num text-base font-extrabold">
                    ฿{ms >= 1_000_000 ? `${ms / 1_000_000}M` : `${ms / 1000}K`}
                  </span>
                  {reached ? (
                    <CheckCircle2 className="size-4 text-positive" aria-hidden />
                  ) : (
                    <span className="num rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {yr ? (th ? `ปี ${yr + 543}` : yr) : '> 30y'}
                    </span>
                  )}
                </div>
                <p className="num mt-1.5 text-[11px] text-muted-foreground">
                  {th ? `4% SWR ≈ ฿${swr.toLocaleString()}/ด.` : `4% SWR ≈ ฿${swr.toLocaleString()}/mo`}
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
                <th className="py-2 text-right font-medium">{th ? 'รายได้ 4%/เดือน' : '4% SWR / mo'}</th>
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
