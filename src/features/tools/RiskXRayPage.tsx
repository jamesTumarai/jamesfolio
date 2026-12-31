import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ArrowLeftRight, CheckCircle2, RotateCcw, ShieldAlert, TrendingDown } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { PageShell, MotionCard } from '@/components/ui/page-motion';
import { Slider } from '@/components/ui/slider';
import { OptionModeControl } from '@/components/OptionModeControl';
import { TickerLogo } from '@/components/TickerLogo';
import { tickerYAxisLabel, useLogoVersion } from '@/lib/tickerLogos';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip, tooltipStyle } from '@/features/dashboard/fmt';
import { cn } from '@/lib/cn';

const SCENARIO_PRESETS = [
  { id: 'covid', shock: -34, fx: 32.5, labelTh: 'COVID-19 (-34%)', labelEn: 'COVID-19 (-34%)' },
  { id: 'tech22', shock: -28, fx: 37.5, labelTh: 'Tech Bear 2022', labelEn: '2022 Tech Bear' },
  { id: 'strongThb', shock: -10, fx: 30.5, labelTh: 'ย่อ -10% + บาทแข็ง ฿30.5', labelEn: '-10% + Strong THB' },
  { id: 'rally', shock: 25, fx: 35.5, labelTh: 'ตลาดกระทิง +25%', labelEn: 'Bull Rally +25%' },
] as const;

const MATRIX_SHOCKS = [-35, -20, -10, 0, 15, 30] as const;
const MATRIX_FX = [30, 32, 34, 36, 38] as const;

export function RiskXRayPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();
  const logoVer = useLogoVersion();

  const [simFxOverride, setSimFxOverride] = useState<number | null>(null);
  const [simShockPct, setSimShockPct] = useState<number>(-20);

  const curFx = data.latestFx || 34;
  const simFx = simFxOverride ?? Number(curFx.toFixed(2));

  const xray = useMemo(() => {
    const pos = data.positions;
    const total = data.totalValueTHB;
    const top1 = pos[0];
    const top3Weight = pos.slice(0, 3).reduce((s, p) => s + p.weight, 0);
    const usdValue = pos.filter((p) => p.currency === 'USD').reduce((s, p) => s + p.valueCcy, 0);
    const thbValue = pos.filter((p) => p.currency === 'THB').reduce((s, p) => s + p.valueTHB, 0);
    const usdSharePct = total > 0 ? ((usdValue * curFx) / total) * 100 : 0;

    // Effective N (inverse HHI) measures true diversification
    const hhi = pos.reduce((s, p) => s + (p.weight / 100) ** 2, 0);
    const effectiveN = hhi > 0 ? 1 / hhi : 0;

    // 4-Axis Radar Scores (0..100)
    const divScore = Math.min(100, Math.round((effectiveN / 10) * 100));
    const capScore = top1 ? Math.max(15, Math.min(100, Math.round(100 - Math.max(0, top1.weight - 15) * 2.2))) : 50;
    const fxBalanceScore = Math.max(20, Math.min(100, Math.round(100 - Math.max(0, Math.abs(usdSharePct - 60) - 10) * 1.4)));
    const dcaScore = Math.min(100, Math.max(25, Math.round((data.dcaStreakMonths / 12) * 100)));
    const breadthScore = Math.min(100, Math.round((pos.length / 10) * 100));

    const score = Math.max(
      25,
      Math.min(100, Math.round(divScore * 0.3 + capScore * 0.3 + fxBalanceScore * 0.15 + dcaScore * 0.15 + breadthScore * 0.1)),
    );

    const alerts: { level: 'warn' | 'ok'; title: string; detail: string; symbol?: string }[] = [];
    if (top1 && top1.weight > 25) {
      alerts.push({
        level: 'warn',
        symbol: top1.symbol,
        title: th ? `กระจุกตัวสูงใน ${top1.symbol} (${top1.weight.toFixed(1)}%)` : `High single-stock weight in ${top1.symbol} (${top1.weight.toFixed(1)}%)`,
        detail: th
          ? 'สัดส่วนเกิน 25% ของพอร์ต หากตัวนี้ผันผวนจะกระทบพอร์ตรวมชัดเจน'
          : 'Exceeds 25% of portfolio — single-stock volatility will strongly move total equity.',
      });
    } else if (top1) {
      alerts.push({
        level: 'ok',
        symbol: top1.symbol,
        title: th ? `คุมน้ำหนักรายตัวได้ดี (สูงสุด ${top1.symbol} ${top1.weight.toFixed(1)}%)` : `Healthy top-stock cap (${top1.symbol} ${top1.weight.toFixed(1)}%)`,
        detail: th ? 'ไม่มีหุ้นตัวใดเกิน 25% ของพอร์ต' : 'No single holding exceeds 25% of the portfolio.',
      });
    }

    if (top3Weight > 65) {
      alerts.push({
        level: 'warn',
        title: th ? `Top 3 ครองพอร์ต ${top3Weight.toFixed(1)}%` : `Top 3 holdings account for ${top3Weight.toFixed(1)}%`,
        detail: th ? 'พิจารณาเติมสินทรัพย์หรือ ETF กระจายความเสี่ยงเพิ่มเติม' : 'Consider diversifying with broad ETFs or defensive assets.',
      });
    }
    if (usdSharePct > 85) {
      alerts.push({
        level: 'warn',
        title: th ? `เปิดรับความเสี่ยงค่าเงิน USD ${usdSharePct.toFixed(0)}%` : `High USD FX exposure (${usdSharePct.toFixed(0)}%)`,
        detail: th
          ? `ค่าเงินเปลี่ยนทุก ฿1/USD กระทบพอร์ตประมาณ ฿${Math.round(usdValue).toLocaleString(locale)}`
          : `Every ฿1/USD shift moves your portfolio by ~฿${Math.round(usdValue).toLocaleString(locale)}.`,
      });
    }
    if (data.dcaStreakMonths >= 6) {
      alerts.push({
        level: 'ok',
        title: th ? `วินัย DCA ยอดเยี่ยม (${data.dcaStreakMonths} เดือนต่อเนื่อง)` : `Strong DCA consistency (${data.dcaStreakMonths} mo streak)`,
        detail: th ? 'การทยอยซื้อสม่ำเสมอช่วยเฉลี่ยต้นทุนและลดความเสี่ยงจังหวะตลาด' : 'Regular DCA smooths out entry price and FX timing risk.',
      });
    }

    // Combined Shock + FX Simulation
    const shockMult = 1 + simShockPct / 100;
    const combinedValTHB = (usdValue * simFx + thbValue) * shockMult;
    const combinedDeltaTHB = combinedValTHB - total;
    const combinedDeltaPct = total > 0 ? (combinedDeltaTHB / total) * 100 : 0;

    // Pure FX Sensitivity Curve
    const fxSteps = [28, 30, 32, 34, 36, 38, 40, 42];
    const fxCurve = fxSteps.map((r) => Math.round(usdValue * r + thbValue));

    // Per-holding impact under active combined scenario
    const holdingImpacts = pos.slice(0, 10).map((p) => {
      const nextVal = (p.currency === 'USD' ? p.valueCcy * simFx : p.valueTHB) * shockMult;
      return {
        symbol: p.symbol,
        deltaTHB: nextVal - p.valueTHB,
      };
    });

    const dcaRecoveryMonths =
      combinedDeltaTHB < 0 && data.avgMonthlyDcaTHB > 0
        ? Math.ceil(Math.abs(combinedDeltaTHB) / data.avgMonthlyDcaTHB)
        : 0;

    return {
      score,
      effectiveN,
      divScore,
      capScore,
      fxBalanceScore,
      dcaScore,
      breadthScore,
      alerts,
      top3Weight,
      usdValue,
      thbValue,
      usdSharePct,
      combinedValTHB,
      combinedDeltaTHB,
      combinedDeltaPct,
      dcaRecoveryMonths,
      fxSteps,
      fxCurve,
      holdingImpacts,
    };
  }, [data, curFx, simFx, simShockPct, th, locale]);

  const radarChart = useMemo<ChartOption>(
    () => ({
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'item',
      },
      radar: {
        radius: '56%',
        center: ['50%', '52%'],
        splitNumber: 4,
        axisNameGap: 8,
        axisName: { color: theme.muted, fontSize: 10.5, lineHeight: 14 },
        splitLine: { lineStyle: { color: theme.border } },
        splitArea: { areaStyle: { color: ['transparent'] } },
        axisLine: { lineStyle: { color: theme.border } },
        indicator: [
          { name: th ? 'การกระจาย (HHI)' : 'Diversification', max: 100 },
          { name: th ? 'คุมน้ำหนัก\nรายตัว' : 'Single-Stock\nCap', max: 100 },
          { name: th ? 'สมดุลค่าเงิน' : 'FX Balance', max: 100 },
          { name: th ? 'วินัย DCA' : 'DCA Discipline', max: 100 },
          { name: th ? 'จำนวน\nหลักทรัพย์' : 'Breadth', max: 100 },
        ],
      },
      series: [
        {
          name: th ? 'สุขภาพพอร์ต' : 'Portfolio Health',
          type: 'radar',
          symbolSize: 5,
          lineStyle: { width: 2, color: theme.primary },
          itemStyle: { color: theme.primary },
          areaStyle: { color: theme.primary, opacity: 0.2 },
          data: [
            {
              value: [xray.divScore, xray.capScore, xray.fxBalanceScore, xray.dcaScore, xray.breadthScore],
              name: th ? 'คะแนนสุขภาพพอร์ต' : 'Health Profile',
            },
          ],
        },
      ],
    }),
    [xray, theme, th],
  );

  const fxChart = useMemo<ChartOption>(
    () => ({
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: theme.border, type: 'dashed' } },
        formatter: (params: unknown) => {
          const item = Array.isArray(params) ? (params[0] as { name?: string; value?: number } | undefined) : undefined;
          const v = Number(item?.value ?? 0);
          const diff = v - data.totalValueTHB;
          const sign = diff >= 0 ? '+' : '−';
          return [
            `<strong>${item?.name ?? ''} / USD</strong>`,
            `${th ? 'มูลค่าพอร์ต' : 'Portfolio'}: <b>฿${money(v, locale, 0)}</b>`,
            `${th ? 'เทียบปัจจุบัน' : 'vs Now'}: <span style="color:${diff >= 0 ? theme.positive : theme.negative}">${sign}฿${money(Math.abs(diff), locale, 0)}</span>`,
          ].join('<br/>');
        },
      },
      grid: { left: 10, right: 16, top: 24, bottom: 22, containLabel: true },
      xAxis: {
        type: 'category',
        data: xray.fxSteps.map((r) => `฿${r}`),
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        scale: true,
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'มูลค่าพอร์ต (THB)' : 'Portfolio Value (THB)',
          type: 'line',
          smooth: true,
          symbolSize: 7,
          lineStyle: { width: 2.5, color: theme.primary },
          itemStyle: { color: theme.primary },
          areaStyle: { opacity: 0.14, color: theme.primary },
          data: xray.fxCurve,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: theme.muted, type: 'dashed', width: 1.5 },
            label: {
              position: 'insideEndTop',
              color: theme.muted,
              fontSize: 10,
              formatter: () => `${th ? 'ปัจจุบัน' : 'Now'} ฿${compact(data.totalValueTHB, locale)}`,
            },
            data: [{ yAxis: Math.round(data.totalValueTHB) }],
          },
        },
      ],
    }),
    [xray.fxSteps, xray.fxCurve, data.totalValueTHB, th, theme, locale],
  );

  const impactBarChart = useMemo<ChartOption>(() => {
    const sorted = [...xray.holdingImpacts].sort((a, b) => a.deltaTHB - b.deltaTHB);
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${v >= 0 ? '+' : '−'}฿${money(Math.abs(v), locale, 0)}`,
      },
      grid: { left: 8, right: 56, top: 12, bottom: 20, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${v < 0 ? '−' : ''}฿${compact(Math.abs(v), locale)}`),
      },
      yAxis: {
        type: 'category',
        data: sorted.map((s) => s.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          sorted.map((s) => s.symbol),
          theme.fg,
        ),
        splitLine: { show: false },
      },
      series: [
        {
          name: th ? 'ผลกระทบสุทธิ (THB)' : 'Net Impact (THB)',
          type: 'bar',
          barMaxWidth: 15,
          label: {
            show: true,
            position: 'right',
            color: theme.muted,
            fontSize: 10,
            formatter: (p: { value?: unknown }) => {
              const v = Number(p.value ?? 0);
              return `${v >= 0 ? '+' : '−'}฿${compact(Math.abs(v), locale)}`;
            },
          },
          data: sorted.map((s) => ({
            value: Math.round(s.deltaTHB),
            itemStyle: {
              color: s.deltaTHB >= 0 ? theme.positive : theme.negative,
              borderRadius: s.deltaTHB >= 0 ? [0, 5, 5, 0] : [5, 0, 0, 5],
            },
          })),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xray.holdingImpacts, theme, th, locale, logoVer]);

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const ringR = 46;
  const ringC = 2 * Math.PI * ringR;
  const scoreTone = xray.score >= 78 ? 'text-positive' : xray.score >= 58 ? 'text-warn' : 'text-negative';

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'สแกนความเสี่ยง · จำลองค่าเงิน & วิกฤตตลาด' : 'Portfolio Risk X-Ray · FX & Stress Test'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'ประเมินสมดุล 5 มิติ ทดสอบแรงกระแทกร่วมระหว่างตลาดหุ้นและอัตราแลกเปลี่ยน พร้อมดูผลกระทบรายหุ้น'
              : '5-axis health radar, combined Market × USD/THB stress matrix, and per-holding drawdown impact.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.hasOptions && <OptionModeControl />}
          <button
            type="button"
            onClick={() => {
              setSimFxOverride(null);
              setSimShockPct(-20);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 px-3.5 text-xs font-semibold text-muted-foreground transition hover:border-foreground/25 hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {th ? 'รีเซ็ตสถานการณ์' : 'Reset Scenario'}
          </button>
        </div>
      </div>

      {/* Top Bento: Health Score + 5-Axis Radar + Risk Diagnostics */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,1.35fr)]">
        <MotionCard delay={0.03} className="flex flex-col justify-between gap-4 p-5">
          <div className="flex items-center gap-4">
            <div className="relative flex size-24 shrink-0 items-center justify-center">
              <svg viewBox="0 0 112 112" className="size-full -rotate-90">
                <circle cx="56" cy="56" r={ringR} fill="none" stroke="var(--muted)" strokeWidth="8.5" />
                <motion.circle
                  cx="56"
                  cy="56"
                  r={ringR}
                  fill="none"
                  stroke="currentColor"
                  className={scoreTone}
                  strokeWidth="8.5"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  initial={{ strokeDashoffset: ringC }}
                  animate={{ strokeDashoffset: ringC * (1 - xray.score / 100) }}
                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>
              <div className="absolute text-center">
                <span className={cn('num text-2xl font-extrabold', scoreTone)} data-unmasked>
                  {xray.score}
                </span>
                <span className="block text-[10px] text-muted-foreground">/ 100</span>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-muted-foreground">{th ? 'คะแนนสุขภาพพอร์ต' : 'Health Score'}</p>
                <span
                  className={cn(
                    'rounded-md border px-1.5 py-0.5 text-[10px] font-bold',
                    xray.score >= 78
                      ? 'border-positive/30 bg-positive/10 text-positive'
                      : xray.score >= 58
                        ? 'border-warn/35 bg-warn/10 text-warn'
                        : 'border-negative/30 bg-negative/10 text-negative',
                  )}
                >
                  {xray.score >= 85 ? 'A' : xray.score >= 72 ? 'B' : xray.score >= 55 ? 'C' : 'D'}
                </span>
              </div>
              <p className="mt-0.5 text-lg font-bold">
                {xray.score >= 78
                  ? th
                    ? 'สมดุลดีมาก'
                    : 'Well Balanced'
                  : xray.score >= 58
                    ? th
                      ? 'ดี · มีจุดควรระวัง'
                      : 'Moderate Risk'
                    : th
                      ? 'กระจุกตัวสูง'
                      : 'Concentrated'}
              </p>
              <p className="num mt-0.5 text-xs text-muted-foreground" data-unmasked>
                Effective N: {xray.effectiveN.toFixed(1)} {th ? 'ตัว' : 'stocks'}
              </p>
            </div>
          </div>

          {/* Compact 3-driver sub-score breakdown so the card explains WHY the score is what it is */}
          <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5">
            {(
              [
                [th ? 'การกระจายตัว' : 'Diversification', xray.divScore],
                [th ? 'คุมน้ำหนักรายตัว' : 'Single-Stock Cap', xray.capScore],
                [th ? 'สมดุลค่าเงิน USD' : 'FX Balance', xray.fxBalanceScore],
              ] as const
            ).map(([lbl, val]) => (
              <div key={lbl} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">{lbl}</span>
                  <span className="num font-semibold" data-unmasked>
                    {val}/100
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-500',
                      val >= 70 ? 'bg-positive' : val >= 45 ? 'bg-warn' : 'bg-negative',
                    )}
                    style={{ width: `${Math.max(4, val)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-border/55 bg-background/45 px-2.5 py-2 text-center">
              <p className="text-[10px] text-muted-foreground">Top 3</p>
              <p className="num mt-0.5 text-sm font-bold" data-unmasked>
                {xray.top3Weight.toFixed(0)}%
              </p>
            </div>
            <div className="rounded-xl border border-border/55 bg-background/45 px-2.5 py-2 text-center">
              <p className="text-[10px] text-muted-foreground">USD</p>
              <p className="num mt-0.5 text-sm font-bold" data-unmasked>
                {xray.usdSharePct.toFixed(0)}%
              </p>
            </div>
            <div className="rounded-xl border border-border/55 bg-background/45 px-2.5 py-2 text-center">
              <p className="text-[10px] text-muted-foreground">{th ? '฿1/USD' : 'Per ฿1 FX'}</p>
              <p className="num mt-0.5 text-sm font-bold">±฿{compact(xray.usdValue, locale)}</p>
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.05} className="flex flex-col justify-between gap-2 p-5">
          <h2 className="text-sm font-semibold">
            {th ? 'เรดาร์ความแข็งแกร่ง 5 มิติ' : '5-Axis Portfolio Health Radar'}
          </h2>
          {!data.loading && (
            <EChart key="radar" option={radarChart} height={220} fill label="Risk Radar" theme={theme} />
          )}
          <div className="grid grid-cols-5 gap-1.5 border-t border-border/50 pt-3 text-center">
            {(
              [
                [th ? 'กระจาย' : 'HHI', xray.divScore],
                [th ? 'รายตัว' : 'Cap', xray.capScore],
                [th ? 'ค่าเงิน' : 'FX', xray.fxBalanceScore],
                ['DCA', xray.dcaScore],
                [th ? 'จำนวน' : 'Count', xray.breadthScore],
              ] as const
            ).map(([lbl, val]) => (
              <div key={lbl} className="rounded-lg bg-muted/35 px-1 py-1.5">
                <span className="block truncate text-[10px] text-muted-foreground">{lbl}</span>
                <span
                  className={cn(
                    'num mt-0.5 block text-xs font-bold',
                    val >= 70 ? 'text-positive' : val >= 45 ? 'text-warn' : 'text-negative',
                  )}
                  data-unmasked
                >
                  {val}
                </span>
              </div>
            ))}
          </div>
        </MotionCard>

        <MotionCard delay={0.08} className="space-y-2.5 p-5">
          <h2 className="text-sm font-semibold">{th ? 'ข้อสังเกตและสัญญาณความเสี่ยง' : 'Risk Diagnostics'}</h2>
          <div className="space-y-2">
            {xray.alerts.map((a, idx) => (
              <div
                key={idx}
                className={cn(
                  'flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs',
                  a.level === 'warn' ? 'border-warn/35 bg-warn/8' : 'border-positive/30 bg-positive/8',
                )}
              >
                {a.level === 'warn' ? (
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                ) : (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">{a.title}</span>
                    {a.symbol && (
                      <button
                        type="button"
                        onClick={() => openTickerDrawer(a.symbol!)}
                        className="inline-flex items-center gap-1 rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary hover:underline"
                      >
                        <TickerLogo symbol={a.symbol} size="xs" />
                        <span>{a.symbol}</span>
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-muted-foreground" data-money>{a.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </MotionCard>
      </div>

      {/* Interactive Combined Scenario Lab (Market Crash + FX Simultaneous Controls) */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.15fr)]">
        <MotionCard delay={0.1} className="flex flex-col justify-between space-y-5 p-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-primary" aria-hidden />
                <h2 className="text-sm font-semibold">
                  {th ? 'ห้องจำลองสถานการณ์ร่วม (ตลาดหุ้น × ค่าเงินบาท)' : 'Combined Scenario Simulator (Market × FX)'}
                </h2>
              </div>
            </div>

            {/* Historical Scenario Presets */}
            <div className="flex flex-wrap gap-1.5">
              {SCENARIO_PRESETS.map((sc) => {
                const active = simShockPct === sc.shock && Math.abs(simFx - sc.fx) < 0.1;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setSimShockPct(sc.shock);
                      setSimFxOverride(sc.fx);
                    }}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border/80 text-muted-foreground hover:border-foreground/25 hover:text-foreground',
                    )}
                  >
                    {th ? sc.labelTh : sc.labelEn}
                  </button>
                );
              })}
            </div>

            <div className="space-y-4 pt-1">
              <Slider
                value={simShockPct}
                min={-60}
                max={50}
                step={5}
                onChange={setSimShockPct}
                accent={simShockPct < 0 ? 'negative' : 'positive'}
                label={th ? 'การเปลี่ยนแปลงราคาหุ้นทั้งตลาด' : 'Market Price Shock'}
                valueLabel={`${simShockPct > 0 ? '+' : ''}${simShockPct}%`}
                minLabel="-60%"
                maxLabel="+50%"
              />

              <Slider
                value={simFx}
                min={28}
                max={42}
                step={0.25}
                onChange={setSimFxOverride}
                label={th ? `อัตราแลกเปลี่ยน USD/THB (ปัจจุบัน ฿${curFx.toFixed(2)})` : `USD/THB Rate (Now ฿${curFx.toFixed(2)})`}
                valueLabel={`฿${simFx.toFixed(2)}`}
                minLabel={th ? '฿28 (บาทแข็งมาก)' : '฿28 (Strong THB)'}
                maxLabel={th ? '฿42 (บาทอ่อนมาก)' : '฿42 (Weak THB)'}
              />
            </div>

            {/* Combined Outcome Readout */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border/75 bg-background/50 p-4">
              <div>
                <p className="text-xs text-muted-foreground">{th ? 'มูลค่าพอร์ตในสถานการณ์นี้' : 'Simulated Portfolio Value'}</p>
                <p className="num mt-1 text-2xl font-extrabold">{fmtTHB(xray.combinedValTHB)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{th ? 'ผลกระทบรวม (ราคา + ค่าเงิน)' : 'Combined Impact'}</p>
                <p
                  className={cn(
                    'num mt-1 text-2xl font-extrabold',
                    xray.combinedDeltaTHB >= 0 ? 'text-positive' : 'text-negative',
                  )}
                >
                  {xray.combinedDeltaTHB >= 0 ? '+' : '−'}
                  {fmtTHB(Math.abs(xray.combinedDeltaTHB))}
                </p>
                <p className="num text-xs text-muted-foreground" data-unmasked>
                  ({xray.combinedDeltaPct >= 0 ? '+' : ''}
                  {xray.combinedDeltaPct.toFixed(1)}%)
                </p>
              </div>
            </div>
          </div>

          {xray.combinedDeltaTHB < 0 && data.avgMonthlyDcaTHB > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-primary/25 bg-primary/8 p-3.5 text-xs">
              <TrendingDown className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <div>
                <p className="font-semibold text-foreground">
                  {th
                    ? `หาก DCA ต่อเนื่องเดือนละ ${fmtTHB(data.avgMonthlyDcaTHB)} จะชดเชยส่วนต่างได้ใน ~${xray.dcaRecoveryMonths} เดือน`
                    : `At your avg DCA of ${fmtTHB(data.avgMonthlyDcaTHB)}/mo, contributions offset this drop in ~${xray.dcaRecoveryMonths} months`}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {th ? 'ยังไม่นับการฟื้นตัวของราคาหุ้นในอนาคต' : 'Before counting any future price recovery.'}
                </p>
              </div>
            </div>
          )}
        </MotionCard>

        {/* Per-Holding Stress Impact */}
        <MotionCard delay={0.14} className="flex flex-col justify-between gap-4 p-5">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">
              {th
                ? `ผลกระทบรายหุ้นภายใต้เงื่อนไข (${simShockPct > 0 ? '+' : ''}${simShockPct}% · ฿${simFx.toFixed(2)})`
                : `Per-Holding Impact (${simShockPct > 0 ? '+' : ''}${simShockPct}% · ฿${simFx.toFixed(2)})`}
            </h2>
            <p className="text-xs text-muted-foreground">
              {th ? 'คลิกแท่งเพื่อเปิดดูรายละเอียดหุ้นตัวนั้น' : 'Click any bar to inspect ticker'}
            </p>
          </div>
          {!data.loading && (
            <EChart
              key={`impact-${simShockPct}-${simFx}`}
              option={impactBarChart}
              height={260}
              fill
              label="Per-Holding Stress Impact"
              theme={theme}
              onClick={(p) => {
                if (p.name) openTickerDrawer(p.name);
              }}
            />
          )}
          {xray.holdingImpacts.length > 0 && (() => {
            const top = [...xray.holdingImpacts].sort((a, b) => Math.abs(b.deltaTHB) - Math.abs(a.deltaTHB))[0]!;
            const sumImpact = xray.holdingImpacts.reduce((s, x) => s + x.deltaTHB, 0);
            return (
              <div className="grid grid-cols-2 gap-2.5 border-t border-border/50 pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => openTickerDrawer(top.symbol)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/45 px-3 py-2 text-left transition hover:border-foreground/25"
                >
                  <span className="min-w-0">
                    <span className="block text-[10px] text-muted-foreground">
                      {th ? 'หุ้นที่กระทบมากสุด' : 'Largest Impact'}
                    </span>
                    <span className="mt-0.5 inline-flex items-center gap-1.5 font-bold">
                      <TickerLogo symbol={top.symbol} size="xs" />
                      <span className="truncate">{top.symbol}</span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      'num shrink-0 font-bold',
                      top.deltaTHB >= 0 ? 'text-positive' : 'text-negative',
                    )}
                  >
                    {top.deltaTHB >= 0 ? '+' : '−'}฿{compact(Math.abs(top.deltaTHB), locale)}
                  </span>
                </button>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/45 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-[10px] text-muted-foreground">
                      {th ? `รวม ${xray.holdingImpacts.length} ตัวหลัก` : `Top ${xray.holdingImpacts.length} Total`}
                    </span>
                    <span className="mt-0.5 block font-semibold text-foreground/90">
                      {simShockPct > 0 ? '+' : ''}
                      {simShockPct}% · ฿{simFx.toFixed(1)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'num shrink-0 font-bold',
                      sumImpact >= 0 ? 'text-positive' : 'text-negative',
                    )}
                  >
                    {sumImpact >= 0 ? '+' : '−'}฿{compact(Math.abs(sumImpact), locale)}
                  </span>
                </div>
              </div>
            );
          })()}
        </MotionCard>
      </div>

      {/* Bottom Row: 2D Stress Matrix + FX Sensitivity Curve */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <MotionCard delay={0.16} className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                {th ? 'ตารางจำลองความเสี่ยง 2 มิติ (ราคาหุ้น × อัตราแลกเปลี่ยน)' : '2D Stress Matrix (Market Shock × USD/THB)'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {th ? 'คลิกช่องใดก็ได้เพื่อตั้งเป็นสถานการณ์จำลองด้านบน' : 'Click any cell to load that scenario above'}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-center text-xs">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="px-2 py-1.5 text-left font-medium">{th ? 'ตลาด \\ เรท' : 'Mkt \\ FX'}</th>
                  {MATRIX_FX.map((fxVal) => (
                    <th key={fxVal} className="num px-2 py-1.5 font-semibold">
                      ฿{fxVal}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIX_SHOCKS.map((shock) => (
                  <tr key={shock}>
                    <td className="num px-2 py-1.5 text-left font-semibold text-muted-foreground">
                      {shock > 0 ? `+${shock}%` : `${shock}%`}
                    </td>
                    {MATRIX_FX.map((fxVal) => {
                      const val = (xray.usdValue * fxVal + xray.thbValue) * (1 + shock / 100);
                      const pct = data.totalValueTHB > 0 ? ((val - data.totalValueTHB) / data.totalValueTHB) * 100 : 0;
                      const selected = simShockPct === shock && Math.abs(simFx - fxVal) < 0.3;
                      const bg =
                        pct >= 15
                          ? 'bg-positive/25 text-positive'
                          : pct > 2
                            ? 'bg-positive/12 text-positive'
                            : pct >= -2
                              ? 'bg-muted/60 text-foreground'
                              : pct > -18
                                ? 'bg-negative/12 text-negative'
                                : 'bg-negative/25 text-negative';
                      return (
                        <td key={fxVal}>
                          <button
                            type="button"
                            onClick={() => {
                              setSimShockPct(shock);
                              setSimFxOverride(fxVal);
                            }}
                            className={cn(
                              'num w-full rounded-lg px-2 py-2 transition-all hover:brightness-110',
                              bg,
                              selected && 'ring-2 ring-primary',
                            )}
                          >
                            <span className="block font-bold">฿{compact(val, locale)}</span>
                            <span className="block text-[10px] opacity-85" data-unmasked>
                              {pct >= 0 ? '+' : ''}
                              {pct.toFixed(0)}%
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </MotionCard>

        <MotionCard delay={0.18} className="flex flex-col justify-between gap-3 p-5">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="size-4 text-primary" aria-hidden />
            <h2 className="text-sm font-semibold">{th ? 'เส้นความอ่อนไหวค่าเงิน (฿28 – ฿42)' : 'FX Sensitivity Curve (฿28 – ฿42)'}</h2>
          </div>
          {data.loading ? (
            <div className="skeleton-shimmer min-h-[240px] flex-1 rounded-xl" />
          ) : (
            <EChart key="fx-curve" option={fxChart} height={240} fill label="FX Sensitivity" theme={theme} />
          )}
          <div className="grid grid-cols-3 gap-2 border-t border-border/50 pt-3 text-center text-xs">
            {(
              [
                { label: th ? 'บาทแข็ง ฿28' : 'Strong ฿28', val: xray.usdValue * 28 + xray.thbValue },
                { label: th ? `ปัจจุบัน ฿${curFx.toFixed(1)}` : `Now ฿${curFx.toFixed(1)}`, val: data.totalValueTHB },
                { label: th ? 'บาทอ่อน ฿42' : 'Weak ฿42', val: xray.usdValue * 42 + xray.thbValue },
              ] as const
            ).map((pt, idx) => {
              const delta = pt.val - data.totalValueTHB;
              return (
                <div key={pt.label} className="rounded-xl border border-border/55 bg-background/45 px-2 py-2">
                  <span className="block text-[10px] text-muted-foreground">{pt.label}</span>
                  <span className="num mt-0.5 block font-bold">฿{compact(pt.val, locale)}</span>
                  <span
                    className={cn(
                      'num block text-[10px] font-semibold',
                      idx === 1 ? 'text-muted-foreground' : delta >= 0 ? 'text-positive' : 'text-negative',
                    )}
                  >
                    {idx === 1 ? (th ? 'ฐานอ้างอิง' : 'Baseline') : `${delta >= 0 ? '+' : '−'}฿${compact(Math.abs(delta), locale)}`}
                  </span>
                </div>
              );
            })}
          </div>
        </MotionCard>
      </div>
    </PageShell>
  );
}
