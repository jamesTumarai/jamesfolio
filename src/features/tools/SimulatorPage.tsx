import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Info, TrendingUp } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { OptionModeControl } from '@/components/OptionModeControl';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import { Slider } from '@/components/ui/slider';
import { Disclosure } from '@/components/ui/disclosure';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip, tooltipStyle } from '@/features/dashboard/fmt';
import taxTable2026 from '@/config/taxTables/2026.json';
import { cn } from '@/lib/cn';

/** Compute progressive Thai Personal Income Tax on net taxable income (THB). */
function computeThaiTax(netIncomeTHB: number): number {
  if (netIncomeTHB <= 0) return 0;
  let tax = 0;
  let prev = 0;
  for (const b of taxTable2026.brackets) {
    const cap = b.upTo === null ? Infinity : Number(b.upTo);
    const rate = Number(b.rate);
    const slice = Math.max(0, Math.min(netIncomeTHB, cap) - prev);
    tax += slice * rate;
    prev = cap;
    if (netIncomeTHB <= cap) break;
  }
  return tax;
}

type SimChartTab = 'methods' | 'priceCurve' | 'lotCosts';

export function SimulatorPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();
  const [params] = useSearchParams();

  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [sellUnitsOverride, setSellUnitsOverride] = useState<number | null>(null);
  const [sellPriceOverride, setSellPriceOverride] = useState<number | null>(null);
  const [fxOverride, setFxOverride] = useState<number | null>(null);
  const [baseNetIncome, setBaseNetIncome] = useState<number>(500000);
  const [chartTab, setChartTab] = useState<SimChartTab>('methods');

  const requested = params.get('symbol')?.toUpperCase() ?? null;
  const pos = useMemo(() => {
    if (data.positions.length === 0) return undefined;
    const sym = selectedSymbol ?? requested;
    return (sym ? data.positions.find((p) => p.symbol === sym) : undefined) ?? data.positions[0];
  }, [data.positions, selectedSymbol, requested]);

  const symbol = pos?.symbol ?? '';
  const sellUnits = sellUnitsOverride ?? (pos ? Number((pos.units * 0.5).toFixed(4)) : 0);
  const sellPrice = sellPriceOverride ?? (pos ? Number(pos.priceCcy.toFixed(2)) : 0);
  const fxRate = fxOverride ?? Number(data.latestFx.toFixed(2));
  const setSellUnits = setSellUnitsOverride;
  const setSellPrice = setSellPriceOverride;
  const setFxRate = setFxOverride;

  const onSelectSymbol = (sym: string) => {
    setSelectedSymbol(sym);
    setSellUnitsOverride(null);
    setSellPriceOverride(null);
  };

  const sim = useMemo(() => {
    if (!pos || sellUnits <= 0 || sellPrice <= 0) return null;
    const units = Math.min(sellUnits, pos.units);
    const fx = pos.currency === 'THB' ? 1 : fxRate;
    const proceedsCcy = units * sellPrice;
    const proceedsTHB = proceedsCcy * fx;

    const openLots = data.fifo.lots
      .filter((l) => l.symbol === pos.symbol && Number(l.unitsRemaining) > 1e-9)
      .sort((a, b) => a.openDate.localeCompare(b.openDate));

    let rem = units;
    let fifoCostCcy = 0;
    let fifoCostTHB = 0;
    const usedLots: { openDate: string; units: number; unitCostCcy: number; costTHB: number; gainTHB: number }[] = [];

    for (const lot of openLots) {
      if (rem <= 1e-9) break;
      const avail = Number(lot.unitsRemaining);
      const take = Math.min(avail, rem);
      const frac = avail > 0 ? take / avail : 0;
      const cCcy = Number(lot.costRemainingCcy) * frac;
      const cTHB = Number(lot.costRemainingTHB) * frac;
      const pTHB = take * sellPrice * fx;
      fifoCostCcy += cCcy;
      fifoCostTHB += cTHB;
      usedLots.push({
        openDate: lot.openDate,
        units: take,
        unitCostCcy: take > 0 ? cCcy / take : 0,
        costTHB: cTHB,
        gainTHB: pTHB - cTHB,
      });
      rem -= take;
    }

    const fifoGainCcy = proceedsCcy - fifoCostCcy;
    const fifoGainTHB = proceedsTHB - fifoCostTHB;
    const fifoPct = fifoCostCcy > 0 ? (fifoGainCcy / fifoCostCcy) * 100 : 0;

    const avgCostCcy = pos.avgCostCcy * units;
    const avgCostTHB = pos.units > 0 ? (pos.costBasisTHB / pos.units) * units : 0;
    const avgGainCcy = proceedsCcy - avgCostCcy;
    const avgGainTHB = proceedsTHB - avgCostTHB;
    const avgPct = avgCostCcy > 0 ? (avgGainCcy / avgCostCcy) * 100 : 0;

    const hifoLots = [...openLots].sort((a, b) => {
      const ca = Number(a.unitsRemaining) > 0 ? Number(a.costRemainingTHB) / Number(a.unitsRemaining) : 0;
      const cb = Number(b.unitsRemaining) > 0 ? Number(b.costRemainingTHB) / Number(b.unitsRemaining) : 0;
      return cb - ca;
    });
    let remHifo = units;
    let hifoCostCcy = 0;
    let hifoCostTHB = 0;
    for (const lot of hifoLots) {
      if (remHifo <= 1e-9) break;
      const avail = Number(lot.unitsRemaining);
      const take = Math.min(avail, remHifo);
      const frac = avail > 0 ? take / avail : 0;
      hifoCostCcy += Number(lot.costRemainingCcy) * frac;
      hifoCostTHB += Number(lot.costRemainingTHB) * frac;
      remHifo -= take;
    }
    const hifoGainCcy = proceedsCcy - hifoCostCcy;
    const hifoGainTHB = proceedsTHB - hifoCostTHB;
    const hifoPct = hifoCostCcy > 0 ? (hifoGainCcy / hifoCostCcy) * 100 : 0;

    const baseTax = computeThaiTax(baseNetIncome);
    const fifoTax =
      pos.market === 'OFFSHORE' && fifoGainTHB > 0 ? computeThaiTax(baseNetIncome + fifoGainTHB) - baseTax : 0;
    const avgTax =
      pos.market === 'OFFSHORE' && avgGainTHB > 0 ? computeThaiTax(baseNetIncome + avgGainTHB) - baseTax : 0;
    const hifoTax =
      pos.market === 'OFFSHORE' && hifoGainTHB > 0 ? computeThaiTax(baseNetIncome + hifoGainTHB) - baseTax : 0;

    // Price sensitivity curve (-30% to +50% around current market price)
    const multipliers = [0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.35, 1.5];
    const pricePoints = multipliers.map((m) => {
      const p = pos.priceCcy * m;
      const proc = units * p * fx;
      const gFifo = proc - fifoCostTHB;
      const taxFifo = pos.market === 'OFFSHORE' && gFifo > 0 ? computeThaiTax(baseNetIncome + gFifo) - baseTax : 0;
      return {
        price: Number(p.toFixed(2)),
        grossGain: Math.round(gFifo),
        netAfterTax: Math.round(gFifo - taxFifo),
      };
    });

    const allOpenLotBars = openLots.slice(0, 16).map((l) => {
      const u = Number(l.unitsRemaining);
      const unitCcy = u > 0 ? Number(l.costRemainingCcy) / u : 0;
      return { date: l.openDate, unitCost: Number(unitCcy.toFixed(2)), units: u };
    });

    return {
      units,
      ccySym: pos.currency === 'THB' ? '฿' : '$',
      proceedsCcy,
      proceedsTHB,
      fifoCostCcy,
      fifoCostTHB,
      fifoGainCcy,
      fifoGainTHB,
      fifoPct,
      fifoTax,
      avgCostCcy,
      avgCostTHB,
      avgGainCcy,
      avgGainTHB,
      avgPct,
      avgTax,
      hifoCostTHB,
      hifoGainCcy,
      hifoGainTHB,
      hifoPct,
      hifoTax,
      taxSavedVsFifo: Math.max(0, fifoTax - hifoTax),
      usedLots,
      pricePoints,
      allOpenLotBars,
    };
  }, [pos, sellUnits, sellPrice, fxRate, baseNetIncome, data.fifo.lots]);

  const lossLots = useMemo(() => {
    const posMap = new Map(data.positions.map((p) => [p.symbol, p]));
    const out: { symbol: string; openDate: string; units: number; unitCost: number; curPrice: number; lossTHB: number; currency: string }[] = [];
    for (const lot of data.fifo.lots) {
      const rem = Number(lot.unitsRemaining);
      if (rem <= 1e-6) continue;
      const p = posMap.get(lot.symbol);
      if (!p) continue;
      const unitCost = Number(lot.costRemainingCcy) / rem;
      const curValTHB = rem * p.priceCcy * (p.currency === 'THB' ? 1 : data.latestFx);
      const costTHB = Number(lot.costRemainingTHB);
      const diffTHB = curValTHB - costTHB;
      if (diffTHB < -200) {
        out.push({
          symbol: lot.symbol,
          openDate: lot.openDate,
          units: rem,
          unitCost,
          curPrice: p.priceCcy,
          lossTHB: diffTHB,
          currency: p.currency,
        });
      }
    }
    return out.sort((a, b) => a.lossTHB - b.lossTHB).slice(0, 12);
  }, [data.fifo.lots, data.positions, data.latestFx]);

  const fmt = (v: number, sym = '฿') =>
    `${sym}${v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const activeChart = useMemo<ChartOption>(() => {
    if (!sim) return {};
    if (chartTab === 'priceCurve') {
      return {
        tooltip: {
          ...tooltipStyle(theme),
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: theme.border, type: 'dashed' } },
          formatter: (params: unknown) => {
            const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : [];
            const pt = sim.pricePoints[list[0]?.dataIndex ?? 0];
            if (!pt) return '';
            return [
              `<strong>${th ? 'ราคาขาย' : 'Sell Price'} ${sim.ccySym}${pt.price}</strong>`,
              `${th ? 'กำไรก่อนภาษี (FIFO)' : 'Pre-tax Gain'}: <b>${pt.grossGain >= 0 ? '+' : '−'}฿${money(Math.abs(pt.grossGain), locale, 0)}</b>`,
              `${th ? 'กำไรสุทธิหลังภาษี' : 'After-tax Net'}: <b style="color:${pt.netAfterTax >= 0 ? theme.positive : theme.negative}">${pt.netAfterTax >= 0 ? '+' : '−'}฿${money(Math.abs(pt.netAfterTax), locale, 0)}</b>`,
            ].join('<br/>');
          },
        },
        legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
        grid: { left: 10, right: 18, top: 34, bottom: 22, containLabel: true },
        xAxis: {
          type: 'category',
          data: sim.pricePoints.map((p) => `${sim.ccySym}${p.price}`),
          ...axisStyle(theme),
          splitLine: { show: false },
        },
        yAxis: {
          type: 'value',
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
        },
        series: [
          {
            name: th ? 'กำไรก่อนภาษี' : 'Pre-Tax Gain',
            type: 'line',
            smooth: true,
            symbolSize: 6,
            itemStyle: { color: theme.info },
            lineStyle: { width: 2, type: 'dashed', color: theme.info },
            data: sim.pricePoints.map((p) => p.grossGain),
          },
          {
            name: th ? 'กำไรสุทธิหลังภาษี' : 'After-Tax Net Gain',
            type: 'line',
            smooth: true,
            symbolSize: 6,
            itemStyle: { color: theme.positive },
            lineStyle: { width: 2.5, color: theme.positive },
            areaStyle: { opacity: 0.14, color: theme.positive },
            data: sim.pricePoints.map((p) => p.netAfterTax),
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: theme.muted, type: 'dashed', width: 1.2 },
              label: { position: 'insideEndTop', color: theme.muted, fontSize: 10, formatter: () => th ? 'จุดคุ้มทุน' : 'Breakeven' },
              data: [{ yAxis: 0 }],
            },
          },
        ],
      };
    }

    if (chartTab === 'lotCosts') {
      return {
        tooltip: {
          ...shadowTooltip(theme),
          valueFormatter: (v: number) => `${sim.ccySym}${v.toFixed(2)}`,
        },
        grid: { left: 10, right: 16, top: 28, bottom: 24, containLabel: true },
        xAxis: {
          type: 'category',
          data: sim.allOpenLotBars.map((l) => l.date.slice(2)),
          ...axisStyle(theme),
          splitLine: { show: false },
        },
        yAxis: {
          type: 'value',
          scale: true,
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: number) => `${sim.ccySym}${v}`),
        },
        series: [
          {
            name: th ? 'ต้นทุนต่อหุ้นรายล็อต' : 'Lot Unit Cost',
            type: 'bar',
            barMaxWidth: 22,
            data: sim.allOpenLotBars.map((l) => ({
              value: l.unitCost,
              itemStyle: {
                color: l.unitCost <= sellPrice ? theme.positive : theme.negative,
                borderRadius: [5, 5, 0, 0],
              },
            })),
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: theme.accent, type: 'dashed', width: 1.8 },
              label: {
                position: 'insideEndTop',
                color: theme.accent,
                fontSize: 10,
                formatter: () => `${th ? 'ราคาขาย' : 'Sell'} ${sim.ccySym}${sellPrice}`,
              },
              data: [{ yAxis: sellPrice }],
            },
          },
        ],
      };
    }

    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `฿${money(v, locale, 0)}`,
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 16, top: 34, bottom: 22, containLabel: true },
      xAxis: {
        type: 'category',
        data: ['FIFO', th ? 'ถัวเฉลี่ย (AVG)' : 'Average', 'HIFO (Specific-ID)'],
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'กำไร/ขาดทุนสุทธิ (THB)' : 'Realized Gain (THB)',
          type: 'bar',
          barMaxWidth: 30,
          itemStyle: { color: theme.positive, borderRadius: [6, 6, 0, 0] },
          data: [Math.round(sim.fifoGainTHB), Math.round(sim.avgGainTHB), Math.round(sim.hifoGainTHB)],
        },
        {
          name: th ? 'ภาษีไทยส่วนเพิ่ม (THB)' : 'Est. Extra Thai Tax (THB)',
          type: 'bar',
          barMaxWidth: 30,
          itemStyle: { color: theme.accent, borderRadius: [6, 6, 0, 0] },
          data: [Math.round(sim.fifoTax), Math.round(sim.avgTax), Math.round(sim.hifoTax)],
        },
      ],
    };
  }, [chartTab, sim, sellPrice, theme, th, locale]);

  const sellPct = pos && pos.units > 0 ? Math.round((sellUnits / pos.units) * 100) : 0;

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'จำลองการขายหุ้น & วางแผนภาษีไทย' : 'What-If Sell & Thai Tax Simulator'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'จำลองกำไร-ขาดทุนจากล็อตจริง เทียบวิธีคิดต้นทุน FIFO · ถัวเฉลี่ย · HIFO ดูเส้นกำไรตามราคาขาย และสแกนล็อตติดลบทั้งพอร์ต'
              : 'Simulate selling from actual open lots, compare FIFO vs Average vs HIFO, inspect price curves, and scan tax-loss lots.'}
          </p>
        </div>
        {data.hasOptions && <OptionModeControl />}
      </div>

      {/* Ticker selector pills */}
      <div className="flex flex-wrap gap-1.5">
        {data.positions.map((p) => (
          <button
            key={p.symbol}
            type="button"
            onClick={() => onSelectSymbol(p.symbol)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
              p.symbol === symbol
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border/75 bg-card text-muted-foreground hover:border-foreground/25 hover:text-foreground',
            )}
          >
            <TickerLogo symbol={p.symbol} size="xs" />
            {formatOptionLabel(p.symbol, true)}
          </button>
        ))}
      </div>

      {pos && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
          {/* Input Form with Sliders */}
          <MotionCard delay={0.04} className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {th ? `ตั้งค่าการขาย: ${pos.symbol}` : `Sell Parameters: ${pos.symbol}`}
              </h2>
              <button
                type="button"
                onClick={() => openTickerDrawer(pos.symbol)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <TrendingUp className="size-3.5" aria-hidden />
                {th ? 'ดูประวัติหุ้นตัวนี้' : 'View history'}
              </button>
            </div>

            <div className="space-y-2.5">
              <Slider
                value={sellPct}
                min={1}
                max={100}
                step={1}
                onChange={(p) => setSellUnits(Number(((pos.units * p) / 100).toFixed(6)))}
                label={th ? `สัดส่วนที่จะขาย (ถืออยู่ ${pos.units.toLocaleString(locale, { maximumFractionDigits: 4 })})` : `Portion to Sell (Held ${pos.units.toFixed(4)})`}
                valueLabel={`${sellPct}%`}
              />
              <input
                type="number"
                min={0}
                max={pos.units}
                step="any"
                value={sellUnits}
                onChange={(e) => setSellUnits(Math.max(0, Math.min(pos.units, Number(e.target.value) || 0)))}
                className="num h-10 w-full rounded-xl border bg-background px-3.5 text-sm font-bold"
              />
              <div className="flex items-center gap-1.5">
                {[0.1, 0.25, 0.5, 0.75, 1].map((frac) => (
                  <button
                    key={frac}
                    type="button"
                    onClick={() => setSellUnits(Number((pos.units * frac).toFixed(6)))}
                    className="flex-1 rounded-full border border-border/75 py-1 text-center text-xs font-medium transition hover:border-primary/40 hover:bg-muted"
                  >
                    {frac * 100}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">
                  {th ? `ราคาขายสมมติ (${pos.currency})` : `Hypothetical Price (${pos.currency})`}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={sellPrice}
                  onChange={(e) => setSellPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="num h-10 w-full rounded-xl border bg-background px-3 text-sm font-bold"
                />
              </label>

              {pos.currency !== 'THB' && (
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{th ? 'อัตราแลกเปลี่ยน (THB/USD)' : 'FX Rate (THB/USD)'}</span>
                  <input
                    type="number"
                    min={1}
                    step={0.1}
                    value={fxRate}
                    onChange={(e) => setFxRate(Math.max(1, Number(e.target.value) || 34))}
                    className="num h-10 w-full rounded-xl border bg-background px-3 text-sm font-bold"
                  />
                </label>
              )}
            </div>

            <Slider
              value={baseNetIncome}
              min={0}
              max={5_000_000}
              step={50_000}
              onChange={setBaseNetIncome}
              label={th ? 'เงินได้สุทธิเดิมในไทยปีนี้ (หลังลดหย่อน)' : 'Existing Thai Net Taxable Income'}
              valueLabel={`฿${baseNetIncome.toLocaleString(locale)}`}
              minLabel="฿0"
              maxLabel="฿5M"
            />

            <p className="flex items-start gap-2 rounded-xl bg-muted/45 p-3 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                {th
                  ? 'ประมาณการภาษีส่วนเพิ่มตามขั้นบันได ภ.ง.ด.90 (0%–35%) เฉพาะกรณีนำกำไรหุ้นต่างประเทศกลับไทยในปีภาษีเดียวกัน'
                  : 'Estimates incremental Thai progressive tax (0%–35%) if offshore capital gains are remitted to Thailand in the same tax year.'}
              </span>
            </p>
          </MotionCard>

          {/* Results Comparison + Interactive Multi-Chart Studio */}
          <div className="space-y-4">
            {sim && (
              <>
                <div className="grid gap-3.5 sm:grid-cols-3">
                  {/* FIFO Card */}
                  <MotionCard delay={0.06} className="space-y-2.5 border-primary/35 p-4">
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">FIFO</span>
                      <span className="num text-[11px] text-muted-foreground" data-unmasked>
                        {sim.usedLots.length} {th ? 'ล็อต' : 'lots'}
                      </span>
                    </div>
                    <div>
                      <p
                        className={cn(
                          'num text-xl font-extrabold',
                          sim.fifoGainTHB >= 0 ? 'text-positive' : 'text-negative',
                        )}
                      >
                        {sim.fifoGainTHB >= 0 ? '+' : '−'}
                        {fmt(Math.abs(sim.fifoGainTHB), '฿')}
                      </p>
                      <p className="num text-[11px] text-muted-foreground">
                        ({sim.fifoPct >= 0 ? '+' : ''}
                        {sim.fifoPct.toFixed(1)}%)
                      </p>
                    </div>
                    <div className="border-t border-border/50 pt-2 text-xs">
                      <span className="text-muted-foreground">{th ? 'ภาษีส่วนเพิ่ม' : 'Extra Tax'}: </span>
                      <span className="num font-bold text-warn">{fmt(sim.fifoTax, '฿')}</span>
                    </div>
                  </MotionCard>

                  {/* AVG Card */}
                  <MotionCard delay={0.09} className="space-y-2.5 p-4">
                    <span className="inline-block rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold">AVG</span>
                    <div>
                      <p
                        className={cn(
                          'num text-xl font-extrabold',
                          sim.avgGainTHB >= 0 ? 'text-positive' : 'text-negative',
                        )}
                      >
                        {sim.avgGainTHB >= 0 ? '+' : '−'}
                        {fmt(Math.abs(sim.avgGainTHB), '฿')}
                      </p>
                      <p className="num text-[11px] text-muted-foreground">
                        ({sim.avgPct >= 0 ? '+' : ''}
                        {sim.avgPct.toFixed(1)}%)
                      </p>
                    </div>
                    <div className="border-t border-border/50 pt-2 text-xs">
                      <span className="text-muted-foreground">{th ? 'ภาษีส่วนเพิ่ม' : 'Extra Tax'}: </span>
                      <span className="num font-bold text-warn">{fmt(sim.avgTax, '฿')}</span>
                    </div>
                  </MotionCard>

                  {/* HIFO Card */}
                  <MotionCard delay={0.12} className="space-y-2.5 border-positive/30 p-4">
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-positive/15 px-2 py-0.5 text-[11px] font-bold text-positive">HIFO</span>
                      {sim.taxSavedVsFifo > 10 && (
                        <span className="num text-[10px] font-bold text-positive">
                          −฿{compact(sim.taxSavedVsFifo, locale)}
                        </span>
                      )}
                    </div>
                    <div>
                      <p
                        className={cn(
                          'num text-xl font-extrabold',
                          sim.hifoGainTHB >= 0 ? 'text-positive' : 'text-negative',
                        )}
                      >
                        {sim.hifoGainTHB >= 0 ? '+' : '−'}
                        {fmt(Math.abs(sim.hifoGainTHB), '฿')}
                      </p>
                      <p className="num text-[11px] text-muted-foreground">
                        ({sim.hifoPct >= 0 ? '+' : ''}
                        {sim.hifoPct.toFixed(1)}%)
                      </p>
                    </div>
                    <div className="border-t border-border/50 pt-2 text-xs">
                      <span className="text-muted-foreground">{th ? 'ภาษีส่วนเพิ่ม' : 'Extra Tax'}: </span>
                      <span className="num font-bold text-warn">{fmt(sim.hifoTax, '฿')}</span>
                    </div>
                  </MotionCard>
                </div>

                {/* Multi-Chart Interactive Studio */}
                <MotionCard delay={0.15} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">
                      {chartTab === 'methods'
                        ? th
                          ? 'เปรียบเทียบกำไรและภาษี: FIFO vs ถัวเฉลี่ย vs HIFO'
                          : 'Method Comparison: Gain vs Extra Tax'
                        : chartTab === 'priceCurve'
                          ? th
                            ? 'เส้นกำไรสุทธิหลังภาษีตามราคาขายสมมติ'
                            : 'Sell Price Sensitivity (Pre-Tax vs After-Tax)'
                          : th
                            ? 'ต้นทุนต่อหุ้นของแต่ละล็อต เทียบราคาขายสมมติ'
                            : 'Open Lot Unit Costs vs Sell Price'}
                    </h3>
                    <SegmentedControl
                      size="sm"
                      value={chartTab}
                      onChange={setChartTab}
                      options={[
                        { value: 'methods', label: th ? 'เทียบวิธีคิด' : 'Methods' },
                        { value: 'priceCurve', label: th ? 'เส้นราคาขาย' : 'Price Curve' },
                        { value: 'lotCosts', label: th ? 'ต้นทุนรายล็อต' : 'Lot Costs' },
                      ]}
                    />
                  </div>
                  <AnimatedSwitch viewKey={`${chartTab}-${pos.symbol}`}>
                    <EChart
                      option={activeChart}
                      height={250}
                      label="Simulation Chart"
                      theme={theme}
                    />
                  </AnimatedSwitch>
                </MotionCard>

                {/* Collapsible FIFO Lot Breakdown */}
                <Disclosure
                  variant="editorial"
                  title={th ? `รายละเอียดล็อตที่จะถูกตัดขายแบบ FIFO (${sim.usedLots.length} ล็อต)` : `FIFO Lots Consumed (${sim.usedLots.length})`}
                >
                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th className="py-2 font-medium">{th ? 'วันที่ซื้อ' : 'Buy Date'}</th>
                          <th className="py-2 text-right font-medium">{th ? 'จำนวนหุ้น' : 'Units'}</th>
                          <th className="py-2 text-right font-medium">{th ? 'ต้นทุน/หุ้น' : 'Unit Cost'}</th>
                          <th className="py-2 text-right font-medium">{th ? 'กำไร/ขาดทุน (THB)' : 'Gain (THB)'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {sim.usedLots.map((l, idx) => (
                          <tr key={`${l.openDate}-${idx}`}>
                            <td className="py-2 font-medium">{l.openDate}</td>
                            <td className="num py-2 text-right">
                              {l.units.toLocaleString(locale, { maximumFractionDigits: 6 })}
                            </td>
                            <td className="num py-2 text-right">{fmt(l.unitCostCcy, sim.ccySym)}</td>
                            <td
                              className={cn(
                                'num py-2 text-right font-semibold',
                                l.gainTHB >= 0 ? 'text-positive' : 'text-negative',
                              )}
                            >
                              {l.gainTHB >= 0 ? '+' : '−'}
                              {fmt(Math.abs(l.gainTHB), '฿')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Disclosure>
              </>
            )}
          </div>
        </div>
      )}

      {/* Portfolio-Wide Tax-Loss Harvesting Scanner */}
      <MotionCard delay={0.2} className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              {th ? 'สแกนล็อตติดลบทั้งพอร์ต (Tax-Loss Harvesting Scanner)' : 'Portfolio Tax-Loss Harvesting Scanner'}
            </h2>
            <p className="text-xs text-muted-foreground">
              {th
                ? 'รวมล็อตหุ้นที่ราคาปัจจุบันต่ำกว่าต้นทุน หากต้องการขายตัดขาดทุนเพื่อนำมาหักลบกำไร'
                : 'Open lots currently below cost basis — potential candidates for loss offsetting.'}
            </p>
          </div>
          <span className="num rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold" data-unmasked>
            {lossLots.length} {th ? 'ล็อต' : 'lots'}
          </span>
        </div>
        {lossLots.length === 0 ? (
          <p className="py-4 text-center text-sm text-positive">
            {th ? 'ยอดเยี่ยม! ไม่มีล็อตใดในพอร์ตที่ขาดทุนเกิน ฿200 ในขณะนี้' : 'Great! No open lots are currently down more than ฿200.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 font-medium">{th ? 'หุ้น' : 'Ticker'}</th>
                  <th className="py-2 font-medium">{th ? 'วันที่ซื้อ' : 'Open Date'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'จำนวนหุ้น' : 'Units'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'ต้นทุน/หุ้น' : 'Lot Cost'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'ราคาล่าสุด' : 'Last Price'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'ผลขาดทุน (THB)' : 'Unrealized Loss'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {lossLots.map((l, i) => (
                  <tr key={`${l.symbol}-${l.openDate}-${i}`} className="hover:bg-muted/30">
                    <td className="py-2 font-bold">
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(l.symbol)}
                        className="hover:text-primary hover:underline"
                      >
                        {l.symbol}
                      </button>
                    </td>
                    <td className="py-2 text-muted-foreground">{l.openDate}</td>
                    <td className="num py-2 text-right">{l.units.toLocaleString(locale, { maximumFractionDigits: 4 })}</td>
                    <td className="num py-2 text-right">
                      {l.currency === 'THB' ? '฿' : '$'}
                      {l.unitCost.toFixed(2)}
                    </td>
                    <td className="num py-2 text-right">
                      {l.currency === 'THB' ? '฿' : '$'}
                      {l.curPrice.toFixed(2)}
                    </td>
                    <td className="num py-2 text-right font-semibold text-negative">
                      −{fmt(Math.abs(l.lossTHB), '฿')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MotionCard>
    </PageShell>
  );
}
