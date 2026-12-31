import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookmarkPlus,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  TrendingDown,
  X,
} from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { PageShell, MotionCard } from '@/components/ui/page-motion';
import { Slider } from '@/components/ui/slider';
import { Disclosure } from '@/components/ui/disclosure';
import { OptionModeControl } from '@/components/OptionModeControl';
import { TickerLogo } from '@/components/TickerLogo';
import { tickerYAxisLabel, useLogoVersion } from '@/lib/tickerLogos';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme, withAlpha } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip, tooltipStyle } from '@/features/dashboard/fmt';
import { readPref, writePref } from '@/lib/safeStorage';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';

const THRESHOLDS_KEY = 'jamesfolio.risk.thresholds.v1';
const SAVED_SCENARIOS_KEY = 'jamesfolio.risk.scenarios.v1';

const SCENARIO_PRESETS = [
  { id: 'covid', shock: -34, fx: 32.5, labelTh: 'COVID-19 (-34%)', labelEn: 'COVID-19 (-34%)' },
  { id: 'tech22', shock: -28, fx: 37.5, labelTh: 'Tech Bear 2022', labelEn: '2022 Tech Bear' },
  { id: 'strongThb', shock: -10, fx: 30.5, labelTh: 'ย่อ -10% + บาทแข็ง ฿30.5', labelEn: '-10% + Strong THB' },
  { id: 'rally', shock: 25, fx: 35.5, labelTh: 'ตลาดกระทิง +25%', labelEn: 'Bull Rally +25%' },
] as const;

const DEFAULT_MATRIX_SHOCKS = [-35, -20, -10, 0, 15, 30];
const DEFAULT_MATRIX_FX = [30, 32, 34, 36, 38];
const DEFENSIVE_SYMS = new Set(['SGOV', 'BIL', 'SHV', 'GLD', 'IAU', 'TLT', 'BND', 'AGG', 'USFR', 'TFLO']);

interface RiskThresholds {
  singleCapPct: number;
  top3CapPct: number;
  usdCapPct: number;
}

interface CustomRiskScenario {
  id: string;
  name: string;
  shock: number;
  fx: number;
  betas: Record<string, number>;
}

const DEFAULT_THRESHOLDS: RiskThresholds = { singleCapPct: 25, top3CapPct: 65, usdCapPct: 85 };

function parseNumList(raw: string, fallback: number[], minVal: number, maxVal: number): number[] {
  const nums = raw
    .split(/[,\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= minVal && n <= maxVal);
  if (nums.length < 2) return fallback;
  return [...new Set(nums)].sort((a, b) => a - b).slice(0, 8);
}

export function RiskXRayPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();
  const logoVer = useLogoVersion();

  const [simFxOverride, setSimFxOverride] = useState<number | null>(null);
  const [simShockPct, setSimShockPct] = useState<number>(-20);
  const [holdingBetas, setHoldingBetas] = useState<Record<string, number>>({});
  const [thresholds, setThresholds] = useState<RiskThresholds>(() =>
    readPref<RiskThresholds>(THRESHOLDS_KEY, DEFAULT_THRESHOLDS),
  );
  const [showThresholdCfg, setShowThresholdCfg] = useState(false);

  const [matrixShocksText, setMatrixShocksText] = useState(DEFAULT_MATRIX_SHOCKS.join(', '));
  const [matrixFxText, setMatrixFxText] = useState(DEFAULT_MATRIX_FX.join(', '));
  const [showMatrixCfg, setShowMatrixCfg] = useState(false);

  const [savedScenarios, setSavedScenarios] = useState<CustomRiskScenario[]>(() =>
    readPref<CustomRiskScenario[]>(SAVED_SCENARIOS_KEY, []),
  );
  const [newScenarioName, setNewScenarioName] = useState('');

  const curFx = data.latestFx || 34;
  const simFx = simFxOverride ?? Number(curFx.toFixed(2));

  const matrixShocks = useMemo(
    () => parseNumList(matrixShocksText, DEFAULT_MATRIX_SHOCKS, -95, 300),
    [matrixShocksText],
  );
  const matrixFx = useMemo(() => parseNumList(matrixFxText, DEFAULT_MATRIX_FX, 15, 100), [matrixFxText]);

  const updateThreshold = (patch: Partial<RiskThresholds>) => {
    const next = { ...thresholds, ...patch };
    setThresholds(next);
    writePref(THRESHOLDS_KEY, next);
  };

  const applyBetaPreset = (kind: 'uniform' | 'defensive' | 'techCrash') => {
    if (kind === 'uniform') {
      setHoldingBetas({});
      return;
    }
    const next: Record<string, number> = {};
    for (const p of data.positions) {
      const sym = p.symbol.toUpperCase();
      if (DEFENSIVE_SYMS.has(sym)) {
        next[p.symbol] = kind === 'defensive' ? 0 : 0.15;
      } else if (kind === 'techCrash') {
        next[p.symbol] = sym === 'VOO' || sym === 'SCHD' ? 0.9 : 1.4;
      } else {
        next[p.symbol] = 1;
      }
    }
    setHoldingBetas(next);
  };

  const activeBetaCount = Object.values(holdingBetas).filter((b) => Math.abs(b - 1) > 1e-4).length;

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

    const divScore = Math.min(100, Math.round((effectiveN / 10) * 100));
    const capSlack = Math.max(0, (top1?.weight ?? 0) - Math.max(10, thresholds.singleCapPct - 10));
    const capScore = top1 ? Math.max(15, Math.min(100, Math.round(100 - capSlack * 2.2))) : 50;
    const fxSlack = Math.max(0, Math.abs(usdSharePct - Math.min(70, thresholds.usdCapPct - 20)) - 10);
    const fxBalanceScore = Math.max(20, Math.min(100, Math.round(100 - fxSlack * 1.4)));
    const dcaScore = Math.min(100, Math.max(25, Math.round((data.dcaStreakMonths / 12) * 100)));
    const breadthScore = Math.min(100, Math.round((pos.length / 10) * 100));

    const score = Math.max(
      25,
      Math.min(100, Math.round(divScore * 0.3 + capScore * 0.3 + fxBalanceScore * 0.15 + dcaScore * 0.15 + breadthScore * 0.1)),
    );

    const alerts: { level: 'warn' | 'ok'; title: string; detail: string; symbol?: string }[] = [];
    if (top1 && top1.weight > thresholds.singleCapPct) {
      alerts.push({
        level: 'warn',
        symbol: top1.symbol,
        title: th ? `กระจุกตัวสูงใน ${top1.symbol} (${top1.weight.toFixed(1)}%)` : `High single-stock weight in ${top1.symbol} (${top1.weight.toFixed(1)}%)`,
        detail: th
          ? `สัดส่วนเกินเพดานที่ตั้งไว้ (${thresholds.singleCapPct}%) หากตัวนี้ผันผวนจะกระทบพอร์ตรวมชัดเจน`
          : `Exceeds your ${thresholds.singleCapPct}% cap — single-stock volatility will strongly move total equity.`,
      });
    } else if (top1) {
      alerts.push({
        level: 'ok',
        symbol: top1.symbol,
        title: th ? `คุมน้ำหนักรายตัวได้ดี (สูงสุด ${top1.symbol} ${top1.weight.toFixed(1)}%)` : `Healthy top-stock cap (${top1.symbol} ${top1.weight.toFixed(1)}%)`,
        detail: th ? `ไม่มีหุ้นตัวใดเกินเพดาน ${thresholds.singleCapPct}% ของพอร์ต` : `No single holding exceeds your ${thresholds.singleCapPct}% cap.`,
      });
    }

    if (top3Weight > thresholds.top3CapPct) {
      alerts.push({
        level: 'warn',
        title: th ? `Top 3 ครองพอร์ต ${top3Weight.toFixed(1)}% (เกณฑ์ ${thresholds.top3CapPct}%)` : `Top 3 holdings account for ${top3Weight.toFixed(1)}% (cap ${thresholds.top3CapPct}%)`,
        detail: th ? 'พิจารณาเติมสินทรัพย์หรือ ETF กระจายความเสี่ยงเพิ่มเติม' : 'Consider diversifying with broad ETFs or defensive assets.',
      });
    }
    if (usdSharePct > thresholds.usdCapPct) {
      alerts.push({
        level: 'warn',
        title: th ? `เปิดรับความเสี่ยงค่าเงิน USD ${usdSharePct.toFixed(0)}% (เกณฑ์ ${thresholds.usdCapPct}%)` : `High USD FX exposure (${usdSharePct.toFixed(0)}%, cap ${thresholds.usdCapPct}%)`,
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

    const evalPortfolio = (shockPct: number, fxVal: number) => {
      let sum = 0;
      for (const p of pos) {
        const beta = holdingBetas[p.symbol] ?? 1;
        const mult = Math.max(0, 1 + (shockPct * beta) / 100);
        const baseTHB = p.currency === 'USD' ? p.valueCcy * fxVal : p.valueTHB;
        sum += baseTHB * mult;
      }
      return sum;
    };

    const combinedValTHB = evalPortfolio(simShockPct, simFx);
    const combinedDeltaTHB = combinedValTHB - total;
    const combinedDeltaPct = total > 0 ? (combinedDeltaTHB / total) * 100 : 0;

    // Pure FX Sensitivity Curve spanning dynamic range (includes matrixFx and current simFx)
    const fxMin = Math.floor(Math.min(28, ...matrixFx, simFx));
    const fxMax = Math.ceil(Math.max(42, ...matrixFx, simFx));
    const fxSteps: number[] = [];
    const span = Math.max(4, fxMax - fxMin);
    const step = span <= 16 ? 2 : Math.ceil(span / 8);
    for (let r = fxMin; r <= fxMax; r += step) fxSteps.push(r);
    if (fxSteps.at(-1) !== fxMax) fxSteps.push(fxMax);
    const fxCurve = fxSteps.map((r) => Math.round(usdValue * r + thbValue));

    // Per-holding impact under active combined scenario (respecting individual beta!)
    const holdingImpacts = pos.slice(0, 10).map((p) => {
      const beta = holdingBetas[p.symbol] ?? 1;
      const mult = Math.max(0, 1 + (simShockPct * beta) / 100);
      const nextVal = (p.currency === 'USD' ? p.valueCcy * simFx : p.valueTHB) * mult;
      return {
        symbol: p.symbol,
        beta,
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
      fxMin,
      fxMax,
      holdingImpacts,
      evalPortfolio,
    };
  }, [data, curFx, simFx, simShockPct, holdingBetas, thresholds, matrixFx, th, locale]);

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
          type: 'radar',
          data: [
            {
              value: [xray.divScore, xray.capScore, xray.fxBalanceScore, xray.dcaScore, xray.breadthScore],
              name: th ? 'คะแนนสุขภาพพอร์ต' : 'Portfolio Health',
              lineStyle: { color: theme.primary, width: 2.5 },
              itemStyle: { color: theme.primary },
              areaStyle: { color: withAlpha(theme.primary, 0.2) },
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
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? (params as { axisValueLabel?: string; value?: number }[]) : [];
          const p = list[0];
          const val = Number(p?.value ?? 0);
          const diff = val - data.totalValueTHB;
          return [
            `<strong>USD/THB = ฿${p?.axisValueLabel}</strong>`,
            `${th ? 'มูลค่าพอร์ต' : 'Portfolio'}: <b>฿${money(val, locale, 0)}</b>`,
            `${th ? 'ส่วนต่าง' : 'Delta'}: <b style="color:${diff >= 0 ? theme.positive : theme.negative}">${diff >= 0 ? '+' : '−'}฿${money(Math.abs(diff), locale, 0)}</b>`,
          ].join('<br/>');
        },
      },
      grid: { left: 12, right: 20, top: 24, bottom: 24, containLabel: true },
      xAxis: {
        type: 'category',
        data: xray.fxSteps.map((s) => String(s)),
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: string) => `฿${v}`),
      },
      yAxis: {
        type: 'value',
        scale: true,
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 7,
          data: xray.fxCurve,
          lineStyle: { width: 2.5, color: theme.primary },
          itemStyle: { color: theme.primary, borderColor: theme.card, borderWidth: 1.5 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: withAlpha(theme.primary, 0.2) },
                { offset: 1, color: withAlpha(theme.primary, 0.02) },
              ],
            },
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: theme.muted, type: 'dashed' },
            label: {
              formatter: `${th ? 'ปัจจุบัน' : 'Now'} ฿${compact(data.totalValueTHB, locale)}`,
              color: theme.muted,
              position: 'insideEndTop',
            },
            data: [{ yAxis: Math.round(data.totalValueTHB) }],
          },
        },
      ],
    }),
    [xray.fxSteps, xray.fxCurve, data.totalValueTHB, theme, locale, th],
  );

  const impactBarChart = useMemo<ChartOption>(() => {
    const items = [...xray.holdingImpacts].reverse();
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${v >= 0 ? '+' : '−'}฿${money(Math.abs(v), locale, 0)}`,
      },
      grid: { left: 10, right: 48, top: 10, bottom: 20, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${v < 0 ? '−' : ''}฿${compact(Math.abs(v), locale)}`),
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          items.map((i) => i.symbol),
          theme.fg,
        ),
      },
      series: [
        {
          name: th ? 'ผลกระทบ (บาท)' : 'Impact (THB)',
          type: 'bar',
          barMaxWidth: 20,
          data: items.map((i) => ({
            value: Math.round(i.deltaTHB),
            itemStyle: {
              color: i.deltaTHB >= 0 ? theme.positive : theme.negative,
              borderRadius: i.deltaTHB >= 0 ? [0, 5, 5, 0] : [5, 0, 0, 5],
            },
          })),
          label: {
            show: true,
            position: 'right',
            fontSize: 11,
            color: theme.muted,
            formatter: (p: { value?: unknown }) => {
              const v = Number(p.value ?? 0);
              return `${v >= 0 ? '+' : '−'}฿${compact(Math.abs(v), locale)}`;
            },
          },
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xray.holdingImpacts, theme, locale, th, logoVer]);

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const saveCustomScenario = () => {
    const name = newScenarioName.trim() || `${simShockPct >= 0 ? '+' : ''}${simShockPct}% · ฿${simFx.toFixed(1)}`;
    const entry: CustomRiskScenario = {
      id: `rs_${Date.now()}`,
      name,
      shock: simShockPct,
      fx: simFx,
      betas: { ...holdingBetas },
    };
    const next = [entry, ...savedScenarios];
    setSavedScenarios(next);
    writePref(SAVED_SCENARIOS_KEY, next);
    setNewScenarioName('');
    toast.success(th ? `บันทึกสถานการณ์ "${name}" แล้ว` : `Saved scenario "${name}"`);
  };

  const ringR = 52;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - xray.score / 100);
  const scoreColor = xray.score >= 75 ? 'var(--positive)' : xray.score >= 50 ? 'var(--warn)' : 'var(--negative)';

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'เอกซเรย์ความเสี่ยงพอร์ต (Risk X-Ray)' : 'Portfolio Risk X-Ray'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'พิมพ์ % Shock / เรท FX ได้อิสระ ปรับ Beta รายหุ้น ตั้งเกณฑ์เตือนและแกนตาราง Stress Matrix เองได้'
              : 'Free numeric Shock & FX inputs, per-holding Beta overrides, custom alert caps, and editable Stress Matrix axes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.hasOptions && <OptionModeControl />}
          <button
            type="button"
            onClick={() => {
              setSimShockPct(-20);
              setSimFxOverride(null);
              setHoldingBetas({});
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {th ? 'รีเซ็ตสถานการณ์' : 'Reset'}
          </button>
        </div>
      </div>

      {/* Top Row: Score Ring + 5-Axis Radar + Risk Diagnostics */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.15fr)]">
        <MotionCard delay={0.03} className="flex flex-col items-center justify-center p-5 text-center">
          <div className="relative flex size-36 items-center justify-center">
            <svg viewBox="0 0 124 124" className="size-full -rotate-90">
              <circle cx="62" cy="62" r={ringR} fill="none" stroke="var(--muted)" strokeWidth="10" />
              <motion.circle
                cx="62"
                cy="62"
                r={ringR}
                fill="none"
                stroke={scoreColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringC}
                initial={{ strokeDashoffset: ringC }}
                animate={{ strokeDashoffset: ringOffset }}
                transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>
            <div className="absolute">
              <p className="num text-3xl font-extrabold" data-unmasked>
                {xray.score}
              </p>
              <p className="text-[10px] font-medium text-muted-foreground">/ 100</p>
            </div>
          </div>
          <p className="mt-2 text-sm font-bold">{th ? 'คะแนนสุขภาพพอร์ต' : 'Portfolio Health Score'}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {th
              ? `Effective N: ${xray.effectiveN.toFixed(1)} ตัว · Top 3: ${xray.top3Weight.toFixed(0)}%`
              : `Effective N: ${xray.effectiveN.toFixed(1)} · Top 3: ${xray.top3Weight.toFixed(0)}%`}
          </p>
          <div className="mt-3 grid w-full grid-cols-2 gap-2 border-t border-border/50 pt-3 text-xs">
            <div className="rounded-xl bg-muted/40 px-2 py-1.5">
              <p className="text-[10px] text-muted-foreground">{th ? 'สัดส่วน USD' : 'USD Share'}</p>
              <p className="num font-bold" data-unmasked>
                {xray.usdSharePct.toFixed(0)}%
              </p>
            </div>
            <div className="rounded-xl bg-muted/40 px-2 py-1.5">
              <p className="text-[10px] text-muted-foreground">{th ? '±฿1/USD กระทบ' : 'Per ฿1/USD'}</p>
              <p className="num font-bold">±฿{compact(xray.usdValue, locale)}</p>
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.06} className="flex flex-col justify-between gap-2 p-4">
          <p className="px-1 text-sm font-semibold">{th ? 'เรดาร์ความแข็งแกร่ง 5 มิติ' : '5-Axis Strength Radar'}</p>
          {data.loading ? (
            <div className="skeleton-shimmer min-h-[220px] flex-1 rounded-xl" />
          ) : (
            <EChart key="radar" option={radarChart} height={220} fill label="Risk Radar" theme={theme} />
          )}
          <div className="grid grid-cols-5 gap-1 border-t border-border/50 pt-2.5 text-center">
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
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{th ? 'ข้อสังเกตและสัญญาณความเสี่ยง' : 'Risk Diagnostics'}</h2>
            <button
              type="button"
              onClick={() => setShowThresholdCfg((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                showThresholdCfg
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border/75 text-muted-foreground hover:text-foreground',
              )}
            >
              <SlidersHorizontal className="size-3" />
              {th ? 'ตั้งเกณฑ์' : 'Caps'}
            </button>
          </div>

          {showThresholdCfg && (
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-border/70 bg-muted/30 p-2.5 text-[11px]">
              <label className="space-y-1">
                <span className="block text-muted-foreground">{th ? 'รายตัว (%)' : 'Single (%)'}</span>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={thresholds.singleCapPct}
                  onChange={(e) => updateThreshold({ singleCapPct: Math.max(5, Math.min(100, Number(e.target.value) || 25)) })}
                  className="num h-8 w-full rounded-lg border bg-background px-2 font-bold"
                  data-unmasked
                />
              </label>
              <label className="space-y-1">
                <span className="block text-muted-foreground">{th ? 'Top 3 (%)' : 'Top 3 (%)'}</span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={thresholds.top3CapPct}
                  onChange={(e) => updateThreshold({ top3CapPct: Math.max(10, Math.min(100, Number(e.target.value) || 65)) })}
                  className="num h-8 w-full rounded-lg border bg-background px-2 font-bold"
                  data-unmasked
                />
              </label>
              <label className="space-y-1">
                <span className="block text-muted-foreground">{th ? 'USD (%)' : 'USD (%)'}</span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={thresholds.usdCapPct}
                  onChange={(e) => updateThreshold({ usdCapPct: Math.max(10, Math.min(100, Number(e.target.value) || 85)) })}
                  className="num h-8 w-full rounded-lg border bg-background px-2 font-bold"
                  data-unmasked
                />
              </label>
            </div>
          )}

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
                  <p className="mt-0.5 text-muted-foreground" data-money>
                    {a.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </MotionCard>
      </div>

      {/* Interactive Combined Scenario Lab (Market Crash + FX + Per-Holding Beta) */}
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

            {/* Historical + Custom Saved Scenario Presets */}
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
              {savedScenarios.map((sc) => (
                <span
                  key={sc.id}
                  className="inline-flex items-center gap-1 rounded-full border border-primary/35 bg-primary/8 px-2.5 py-1 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSimShockPct(sc.shock);
                      setSimFxOverride(sc.fx);
                      setHoldingBetas(sc.betas);
                    }}
                    className="font-semibold text-primary"
                  >
                    {sc.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = savedScenarios.filter((x) => x.id !== sc.id);
                      setSavedScenarios(next);
                      writePref(SAVED_SCENARIOS_KEY, next);
                    }}
                    className="text-muted-foreground hover:text-negative"
                    aria-label={`Delete ${sc.name}`}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="space-y-4 pt-1">
              <Slider
                value={simShockPct}
                min={-60}
                max={50}
                step={1}
                inputMin={-99}
                inputMax={500}
                signed
                suffix="%"
                onChange={setSimShockPct}
                accent={simShockPct < 0 ? 'negative' : 'positive'}
                label={th ? 'การเปลี่ยนแปลงราคาหุ้นทั้งตลาด' : 'Market Price Shock'}
                minLabel="-60%"
                maxLabel="+50%"
              />

              <Slider
                value={simFx}
                min={28}
                max={42}
                step={0.1}
                inputMin={15}
                inputMax={100}
                prefix="฿"
                decimals={2}
                onChange={setSimFxOverride}
                label={th ? `อัตราแลกเปลี่ยน USD/THB (ปัจจุบัน ฿${curFx.toFixed(2)})` : `USD/THB Rate (Now ฿${curFx.toFixed(2)})`}
                minLabel={th ? '฿28 (บาทแข็งมาก)' : '฿28 (Strong THB)'}
                maxLabel={th ? '฿42 (บาทอ่อนมาก)' : '฿42 (Weak THB)'}
              />
            </div>

            {/* Per-Holding Beta / Shock Multipliers */}
            <Disclosure
              variant="editorial"
              title={
                <span className="inline-flex items-center gap-2 text-xs font-semibold">
                  <span>{th ? 'ปรับตัวคูณความผันผวน (Beta) รายหุ้น' : 'Per-Holding Shock Sensitivity (Beta)'}</span>
                  {activeBetaCount > 0 && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] text-primary">
                      {th ? `ปรับเอง ${activeBetaCount} ตัว` : `${activeBetaCount} custom`}
                    </span>
                  )}
                </span>
              }
              className="border-b-0"
            >
              <div className="space-y-2.5 pt-2">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => applyBetaPreset('uniform')}
                    className="rounded-full border border-border/80 px-2.5 py-0.5 hover:bg-muted"
                  >
                    {th ? 'เท่ากันทุกตัว (1.0x)' : 'Uniform (1.0x)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBetaPreset('defensive')}
                    className="rounded-full border border-border/80 px-2.5 py-0.5 hover:bg-muted"
                  >
                    {th ? 'แยก Defensive (ทอง/พันธบัตร 0x)' : 'Defensive 0x (GLD/SGOV)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBetaPreset('techCrash')}
                    className="rounded-full border border-border/80 px-2.5 py-0.5 hover:bg-muted"
                  >
                    {th ? 'Growth แรงกว่า (1.4x)' : 'High-Beta Growth (1.4x)'}
                  </button>
                </div>
                <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                  {data.positions.slice(0, 12).map((p) => {
                    const beta = holdingBetas[p.symbol] ?? 1;
                    const effShock = simShockPct * beta;
                    return (
                      <div
                        key={p.symbol}
                        className="flex items-center justify-between gap-1.5 rounded-lg border border-border/65 bg-background/50 px-2 py-1 text-xs"
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                          <TickerLogo symbol={p.symbol} size="xs" />
                          <span className="truncate">{p.symbol}</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.1"
                            min={-3}
                            max={5}
                            value={beta}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (!Number.isFinite(v)) return;
                              setHoldingBetas((prev) => ({ ...prev, [p.symbol]: v }));
                            }}
                            className="num h-6 w-12 rounded border bg-background px-1 text-right text-[11px] font-bold"
                            data-unmasked
                          />
                          <span
                            className={cn(
                              'num w-11 text-right text-[10px]',
                              effShock < 0 ? 'text-negative' : effShock > 0 ? 'text-positive' : 'text-muted-foreground',
                            )}
                            data-unmasked
                          >
                            {effShock > 0 ? '+' : ''}
                            {effShock.toFixed(0)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Disclosure>

            {/* Save Custom Scenario */}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newScenarioName}
                onChange={(e) => setNewScenarioName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveCustomScenario()}
                placeholder={th ? 'ชื่อสถานการณ์ที่จะเซฟ (เช่น วิกฤต -45%)' : 'Save scenario name...'}
                className="h-8 flex-1 rounded-lg border bg-background px-2.5 text-xs"
              />
              <button
                type="button"
                onClick={saveCustomScenario}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-muted/40 px-2.5 text-xs font-semibold hover:border-primary/50 hover:text-primary"
              >
                <BookmarkPlus className="size-3.5" />
                {th ? 'บันทึก' : 'Save'}
              </button>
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
              {th
                ? activeBetaCount > 0
                  ? `คำนวณรวมตัวคูณ Beta รายหุ้น (${activeBetaCount} ตัว) · คลิกแท่งเพื่อดูรายละเอียด`
                  : 'คลิกแท่งเพื่อเปิดดูรายละเอียดหุ้นตัวนั้น'
                : activeBetaCount > 0
                  ? `Includes ${activeBetaCount} custom Beta overrides · click bar to inspect`
                  : 'Click any bar to inspect ticker'}
            </p>
          </div>
          {!data.loading && (
            <EChart
              key={`impact-${simShockPct}-${simFx}-${activeBetaCount}`}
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
          {xray.holdingImpacts.length > 0 &&
            (() => {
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

      {/* Bottom Row: Editable 2D Stress Matrix + FX Sensitivity Curve */}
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
            <button
              type="button"
              onClick={() => setShowMatrixCfg((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                showMatrixCfg
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border/75 text-muted-foreground hover:text-foreground',
              )}
            >
              <SlidersHorizontal className="size-3" />
              {th ? 'ปรับแกนตาราง' : 'Edit Axes'}
            </button>
          </div>

          {showMatrixCfg && (
            <div className="grid gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs sm:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-[11px] text-muted-foreground">
                  {th ? 'ขั้น % ตลาด (คั่นด้วยจุลภาค)' : 'Shock % steps (comma-separated)'}
                </span>
                <input
                  type="text"
                  value={matrixShocksText}
                  onChange={(e) => setMatrixShocksText(e.target.value)}
                  className="num h-8 w-full rounded-lg border bg-background px-2.5 text-xs"
                  data-unmasked
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-muted-foreground">
                  {th ? 'ขั้นเรท USD/THB (คั่นด้วยจุลภาค)' : 'USD/THB steps (comma-separated)'}
                </span>
                <input
                  type="text"
                  value={matrixFxText}
                  onChange={(e) => setMatrixFxText(e.target.value)}
                  className="num h-8 w-full rounded-lg border bg-background px-2.5 text-xs"
                  data-unmasked
                />
              </label>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-center text-xs">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="px-2 py-1.5 text-left font-medium">{th ? 'ตลาด \\ เรท' : 'Mkt \\ FX'}</th>
                  {matrixFx.map((fxVal) => (
                    <th key={fxVal} className="num px-2 py-1.5 font-semibold" data-unmasked>
                      ฿{fxVal}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixShocks.map((shock) => (
                  <tr key={shock}>
                    <td className="num px-2 py-1.5 text-left font-semibold text-muted-foreground" data-unmasked>
                      {shock > 0 ? `+${shock}%` : `${shock}%`}
                    </td>
                    {matrixFx.map((fxVal) => {
                      const val = xray.evalPortfolio(shock, fxVal);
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
            <h2 className="text-sm font-semibold">
              {th ? `เส้นความอ่อนไหวค่าเงิน (฿${xray.fxMin} – ฿${xray.fxMax})` : `FX Sensitivity Curve (฿${xray.fxMin} – ฿${xray.fxMax})`}
            </h2>
          </div>
          {data.loading ? (
            <div className="skeleton-shimmer min-h-[240px] flex-1 rounded-xl" />
          ) : (
            <EChart key={`fx-curve-${xray.fxMin}-${xray.fxMax}`} option={fxChart} height={240} fill label="FX Sensitivity" theme={theme} />
          )}
          <div className="grid grid-cols-3 gap-2 border-t border-border/50 pt-3 text-center text-xs">
            {(
              [
                { label: th ? `บาทแข็ง ฿${xray.fxMin}` : `Strong ฿${xray.fxMin}`, val: xray.usdValue * xray.fxMin + xray.thbValue },
                { label: th ? `ปัจจุบัน ฿${curFx.toFixed(1)}` : `Now ฿${curFx.toFixed(1)}`, val: data.totalValueTHB },
                { label: th ? `บาทอ่อน ฿${xray.fxMax}` : `Weak ฿${xray.fxMax}`, val: xray.usdValue * xray.fxMax + xray.thbValue },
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
