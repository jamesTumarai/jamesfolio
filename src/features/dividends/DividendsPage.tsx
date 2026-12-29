import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, Coins, ExternalLink, Percent, TrendingUp } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from '@/features/tools/usePortfolioData';
import { usesStatementDividends } from '@/domain/otherBroker';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Disclosure } from '@/components/ui/disclosure';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { TickerLogo } from '@/components/TickerLogo';
import { useLogoVersion } from '@/lib/tickerLogos';
import { EChart } from '@/features/dashboard/charts/EChart';
import { buildCleanDonut } from '@/features/dashboard/charts/donut';
import { useChartTheme, withAlpha } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, monthLabel, shadowTooltip, tooltipStyle } from '@/features/dashboard/fmt';
import { cn } from '@/lib/cn';

const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface UnifiedDividend {
  date: string;
  symbol: string;
  grossTHB: number;
  whtTHB: number;
  netTHB: number;
  source: string;
}

const num = (s: string | undefined) => (s ? Number(s) || 0 : 0);

type MainChartMode = 'calendar' | 'snowball';
type SideChartMode = 'annual' | 'byTicker';

export function DividendsPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();
  const logoVer = useLogoVersion();

  const [ccy, setCcy] = useState<'THB' | 'USD'>('THB');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [mainMode, setMainMode] = useState<MainChartMode>('calendar');
  const [sideMode, setSideMode] = useState<SideChartMode>('annual');

  const fx = data.latestFx || 34;
  const sym = ccy === 'THB' ? '฿' : '$';
  const toView = (thbVal: number) => (ccy === 'THB' ? thbVal : thbVal / fx);

  const allItems = useMemo(() => {
    const items: UnifiedDividend[] = [];
    for (const d of data.dividends) {
      const rate = num(d.fxAtPay) || data.latestFx;
      items.push({
        date: d.payDate,
        symbol: d.symbol || 'OFFSHORE',
        grossTHB: num(d.grossUSD) * rate,
        whtTHB: num(d.whtUSD) * rate,
        netTHB: num(d.netUSD) * rate,
        source: d.source ?? 'MANUAL',
      });
    }
    if (usesStatementDividends(data.dividends)) {
      for (const d of data.statementDividends) {
        items.push({
          date: d.payDate,
          symbol: 'OFFSHORE (Statement)',
          grossTHB: d.grossUSD * d.fx,
          whtTHB: d.whtUSD * d.fx,
          netTHB: d.netUSD * d.fx,
          source: 'STATEMENT',
        });
      }
    }
    for (const td of data.thaiDividends) {
      const g = num(td.grossTHB);
      const w = num(td.whtTHB);
      items.push({
        date: td.payDate,
        symbol: td.symbol,
        grossTHB: g,
        whtTHB: w,
        netTHB: g - w,
        source: 'THAI',
      });
    }
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [data]);

  const availableYears = useMemo(() => {
    const set = new Set(allItems.map((i) => i.date.slice(0, 4)).filter(Boolean));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [allItems]);

  const model = useMemo(() => {
    const items = yearFilter === 'all' ? allItems : allItems.filter((i) => i.date.startsWith(yearFilter));

    const byMonth = new Array<number>(12).fill(0);
    const byYear = new Map<string, { net: number; wht: number }>();
    const byYearMonth = new Map<string, number[]>();
    const byYM = new Map<string, number>();
    const bySymbol = new Map<string, { netTHB: number; whtTHB: number; count: number; lastDate: string }>();

    for (const it of items) {
      const m = Number(it.date.slice(5, 7)) - 1;
      const y = it.date.slice(0, 4);
      const ym = it.date.slice(0, 7);
      if (m >= 0 && m < 12) {
        byMonth[m] = (byMonth[m] ?? 0) + it.netTHB;
        const arr = byYearMonth.get(y) ?? new Array<number>(12).fill(0);
        arr[m] = (arr[m] ?? 0) + it.netTHB;
        byYearMonth.set(y, arr);
      }
      const yr = byYear.get(y) ?? { net: 0, wht: 0 };
      yr.net += it.netTHB;
      yr.wht += it.whtTHB;
      byYear.set(y, yr);
      byYM.set(ym, (byYM.get(ym) ?? 0) + it.netTHB);

      const cur = bySymbol.get(it.symbol) ?? { netTHB: 0, whtTHB: 0, count: 0, lastDate: '' };
      cur.netTHB += it.netTHB;
      cur.whtTHB += it.whtTHB;
      cur.count += 1;
      if (it.date > cur.lastDate) cur.lastDate = it.date;
      bySymbol.set(it.symbol, cur);
    }

    const totalNet = items.reduce((s, i) => s + i.netTHB, 0);
    const totalWht = items.reduce((s, i) => s + i.whtTHB, 0);
    const totalGross = totalNet + totalWht;
    const keepPct = totalGross > 0 ? (totalNet / totalGross) * 100 : 100;
    const yearsCount = Math.max(1, byYear.size);
    const estAnnual = totalNet / yearsCount;
    const yoc = data.totalCostTHB > 0 ? (estAnnual / data.totalCostTHB) * 100 : 0;

    // Peak calendar month
    let peakMonthIdx = 0;
    let peakMonthVal = 0;
    byMonth.forEach((v, idx) => {
      if (v > peakMonthVal) {
        peakMonthVal = v;
        peakMonthIdx = idx;
      }
    });

    // Cumulative snowball series by YYYY-MM
    const ymSorted = [...byYM.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const snowball: { ym: string; monthly: number; cum: number }[] = [];
    let runningCum = 0;
    for (const [ym, v] of ymSorted) {
      runningCum += v;
      snowball.push({ ym, monthly: v, cum: runningCum });
    }

    const costBySymbol = new Map(data.positions.map((p) => [p.symbol, p.costBasisTHB]));
    const symbolRows = [...bySymbol.entries()]
      .map(([symbol, v]) => {
        const cost = costBySymbol.get(symbol) ?? 0;
        return {
          symbol,
          ...v,
          share: totalNet > 0 ? (v.netTHB / totalNet) * 100 : 0,
          yoc: cost > 0 ? (v.netTHB / yearsCount / cost) * 100 : null,
        };
      })
      .sort((a, b) => b.netTHB - a.netTHB);

    const years = [...byYear.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return {
      items,
      byMonth,
      byYearMonth,
      years,
      symbolRows,
      snowball,
      totalNet,
      totalWht,
      keepPct,
      estAnnual,
      yoc,
      peakMonthIdx,
      peakMonthVal,
    };
  }, [allItems, yearFilter, data.totalCostTHB, data.positions]);

  const mainChartOption = useMemo<ChartOption>(() => {
    if (mainMode === 'snowball') {
      return {
        tooltip: {
          ...tooltipStyle(theme),
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: theme.border, type: 'dashed' } },
          formatter: (params: unknown) => {
            const list = Array.isArray(params) ? (params as { dataIndex?: number; axisValueLabel?: string }[]) : [];
            const idx = list[0]?.dataIndex ?? 0;
            const pt = model.snowball[idx];
            if (!pt) return '';
            return [
              `<strong>${list[0]?.axisValueLabel ?? pt.ym}</strong>`,
              `${th ? 'รับเดือนนี้' : 'Month'}: <b>${sym}${money(toView(pt.monthly), locale)}</b>`,
              `${th ? 'สะสมรวม' : 'Cumulative'}: <b style="color:${theme.positive}">${sym}${money(toView(pt.cum), locale)}</b>`,
            ].join('<br/>');
          },
        },
        legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
        grid: { left: 10, right: 16, top: 34, bottom: 24, containLabel: true },
        xAxis: {
          type: 'category',
          data: model.snowball.map((s) => monthLabel(s.ym, locale)),
          ...axisStyle(theme),
          splitLine: { show: false },
        },
        yAxis: [
          {
            type: 'value',
            ...axisStyle(theme),
            axisLabel: axisLabelFmt(theme, (v: number) => `${sym}${compact(v, locale)}`),
          },
        ],
        series: [
          {
            name: th ? 'รับรายเดือน' : 'Monthly Payout',
            type: 'bar',
            barMaxWidth: 18,
            itemStyle: { color: withAlpha(theme.primary, 0.45), borderRadius: [4, 4, 0, 0] },
            data: model.snowball.map((s) => Math.round(toView(s.monthly) * 100) / 100),
          },
          {
            name: th ? 'ปันผลสะสม (Snowball)' : 'Cumulative Snowball',
            type: 'line',
            smooth: true,
            symbol: 'none',
            itemStyle: { color: theme.positive },
            lineStyle: { width: 2.5, color: theme.positive },
            areaStyle: { opacity: 0.16, color: theme.positive },
            data: model.snowball.map((s) => Math.round(toView(s.cum) * 100) / 100),
          },
        ],
      };
    }

    const yearKeys = model.years.map(([y]) => y);
    const avgMonth = toView(model.totalNet / 12);
    const series = yearKeys.map((y, idx) => ({
      name: th ? `${Number(y) + 543}` : y,
      type: 'bar' as const,
      stack: 'div',
      barMaxWidth: 32,
      itemStyle: {
        color: theme.palette[idx % theme.palette.length],
        borderRadius: idx === yearKeys.length - 1 ? [6, 6, 0, 0] : [0, 0, 0, 0],
      },
      data: (model.byYearMonth.get(y) ?? new Array<number>(12).fill(0)).map((v) => Math.round(toView(v) * 100) / 100),
      ...(idx === 0 && avgMonth > 0
        ? {
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: theme.muted, type: 'dashed' as const, width: 1.5 },
              label: {
                position: 'insideStartTop',
                color: theme.muted,
                fontSize: 11,
                backgroundColor: theme.card,
                padding: [2, 6],
                borderRadius: 4,
                formatter: () => `${th ? 'เฉลี่ย' : 'Avg'} ${sym}${compact(avgMonth, locale)}`,
              },
              data: [{ yAxis: Math.round(avgMonth) }],
            },
          }
        : {}),
    }));

    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${sym}${money(v, locale)}`,
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 20, top: 36, bottom: 24, containLabel: true },
      xAxis: {
        type: 'category',
        data: th ? MONTHS_TH : MONTHS_EN,
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${sym}${compact(v, locale)}`),
      },
      series,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainMode, model, ccy, fx, th, theme, locale]);

  const sideChartOption = useMemo<ChartOption>(() => {
    if (sideMode === 'byTicker') {
      const top = model.symbolRows.slice(0, 6);
      const rest = model.symbolRows.slice(6).reduce((s, r) => s + r.netTHB, 0);
      const pieData = [
        ...top.map((r) => ({ name: r.symbol, value: Math.round(toView(r.netTHB) * 100) / 100 })),
        ...(rest > 0 ? [{ name: th ? 'อื่นๆ' : 'Others', value: Math.round(toView(rest) * 100) / 100 }] : []),
      ];
      return buildCleanDonut({
        data: pieData,
        theme,
        centerText: `${sym}${compact(toView(model.totalNet), locale)}`,
        centerSubtext: th ? 'ปันผลสุทธิ' : 'Net Div',
        formatValue: (v) => `${sym}${money(v, locale)}`,
        tickerLogos: true,
      });
    }

    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${sym}${money(v, locale)}`,
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 16, top: 34, bottom: 24, containLabel: true },
      xAxis: {
        type: 'category',
        data: model.years.map(([y]) => (th ? String(Number(y) + 543) : y)),
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${sym}${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'รับสุทธิ' : 'Net',
          type: 'bar',
          stack: 'yr',
          barMaxWidth: 40,
          itemStyle: { color: theme.positive, borderRadius: [0, 0, 0, 0] },
          data: model.years.map(([, v]) => Math.round(toView(v.net) * 100) / 100),
        },
        {
          name: th ? 'ภาษีหัก ณ ที่จ่าย' : 'WHT',
          type: 'bar',
          stack: 'yr',
          barMaxWidth: 40,
          itemStyle: { color: withAlpha(theme.accent, 0.9), borderRadius: [6, 6, 0, 0] },
          data: model.years.map(([, v]) => Math.round(toView(v.wht) * 100) / 100),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideMode, model, ccy, fx, th, theme, locale, logoVer]);

  const fmtMoney = (v: number) =>
    `${sym}${toView(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const maxMonthVal = Math.max(...model.byMonth, 1);

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'ปฏิทินปันผล & กระแสเงินสดรับ' : 'Dividend Calendar & Income Forecast'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'วิเคราะห์กระแสเงินสดปันผลสุทธิ ภาษีหัก ณ ที่จ่าย เส้นโค้งทบต้น Snowball และ Yield on Cost รายหุ้น'
              : 'Monthly dividend calendar, withholding tax efficiency, cumulative snowball curve, and Yield on Cost.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableYears.length > 1 && (
            <SegmentedControl
              size="sm"
              value={yearFilter}
              onChange={setYearFilter}
              options={[
                { value: 'all', label: th ? 'ทุกปี' : 'All' },
                ...availableYears.slice(0, 4).map((y) => ({
                  value: y,
                  label: th ? String(Number(y) + 543) : y,
                })),
              ]}
            />
          )}
          <SegmentedControl
            size="sm"
            value={ccy}
            onChange={setCcy}
            options={[
              { value: 'THB', label: 'THB' },
              { value: 'USD', label: 'USD' },
            ]}
          />
          <Link
            to="/tax"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 bg-transparent px-3.5 text-xs font-semibold hover:border-foreground/25 hover:bg-muted/50"
          >
            {th ? 'จัดการในหน้าภาษี' : 'Edit in Tax'}
            <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      {/* Asymmetric Bento KPI Row */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <MotionCard delay={0.02} className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Coins className="size-3.5 text-primary" aria-hidden />
              {th ? 'ปันผลรับสุทธิสะสม' : 'Total Net Dividends'}
            </div>
            <p className="num mt-1 text-3xl font-extrabold tracking-tight text-positive">
              <AnimatedNumber value={toView(model.totalNet)} format={(v) => `${sym}${money(v, locale)}`} />
            </p>
            <p className="num mt-1 text-xs text-muted-foreground">
              {th ? `หักภาษี ณ ที่จ่าย ${fmtMoney(model.totalWht)}` : `WHT paid ${fmtMoney(model.totalWht)}`}
            </p>
          </div>
          <div className="mt-3.5 border-t border-border/50 pt-2.5">
            <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
              <span>{th ? 'รับสุทธิ' : 'Net kept'} {model.keepPct.toFixed(0)}%</span>
              <span>WHT {(100 - model.keepPct).toFixed(0)}%</span>
            </div>
            <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted">
              <span className="rounded-full bg-positive/80" style={{ width: `${model.keepPct}%` }} />
              <span className="flex-1 rounded-full bg-accent/70" />
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.05} className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <CalendarDays className="size-3.5 text-primary" aria-hidden />
              {th ? 'เฉลี่ยต่อปี / ต่อเดือน' : 'Avg Annual / Monthly'}
            </div>
            <p className="num mt-1 text-2xl font-bold tracking-tight">{fmtMoney(model.estAnnual)}</p>
            <p className="num mt-1 text-xs text-muted-foreground">
              ≈ {fmtMoney(model.estAnnual / 12)} / {th ? 'เดือน' : 'mo'}
            </p>
          </div>
          <p className="mt-3.5 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
            {th ? 'เดือนจ่ายสูงสุด' : 'Peak month'}:{' '}
            <span className="font-semibold text-foreground">
              {(th ? MONTHS_TH : MONTHS_EN)[model.peakMonthIdx]} ({fmtMoney(model.peakMonthVal)})
            </span>
          </p>
        </MotionCard>

        <MotionCard delay={0.08} className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Percent className="size-3.5 text-primary" aria-hidden />
              {th ? 'Yield on Cost (โดยประมาณ)' : 'Est. Yield on Cost'}
            </div>
            <p className="num mt-1 text-2xl font-bold tracking-tight" data-unmasked>
              {model.yoc.toFixed(2)}%
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {th ? 'เทียบกับต้นทุนพอร์ตคงเหลือ' : 'Against remaining cost basis'}
            </p>
          </div>
          <p className="mt-3.5 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
            {th ? 'เฉลี่ยต่อวัน' : 'Per day'}:{' '}
            <span className="num font-semibold text-foreground">{fmtMoney(model.estAnnual / 365)}</span>
          </p>
        </MotionCard>

        <MotionCard delay={0.11} className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <TrendingUp className="size-3.5 text-primary" aria-hidden />
              {th ? 'ความถี่การจ่ายปันผล' : 'Payout Activity'}
            </div>
            <p className="num mt-1 text-2xl font-bold tracking-tight" data-unmasked>
              {model.items.length}{' '}
              <span className="text-sm font-medium text-muted-foreground">{th ? 'ครั้ง' : 'payouts'}</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {th ? `${model.years.length} ปี · ${model.symbolRows.length} แหล่งที่มา` : `${model.years.length} yr(s) · ${model.symbolRows.length} payer(s)`}
            </p>
          </div>
          <p className="mt-3.5 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
            {th ? 'รับล่าสุด' : 'Latest'}:{' '}
            <span className="num font-semibold text-foreground">{model.items[0]?.date ?? '–'}</span>
          </p>
        </MotionCard>
      </div>

      {/* 12-Month Calendar Heat Strip */}
      {model.items.length > 0 && (
        <MotionCard delay={0.12} className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{th ? 'ปฏิทินความหนาแน่นปันผล 12 เดือน' : '12-Month Dividend Rhythm Heatmap'}</h2>
            <span className="text-[11px] text-muted-foreground">{th ? 'สีเข้ม = เดือนที่รับปันผลมาก' : 'Darker = higher payout month'}</span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
            {model.byMonth.map((val, idx) => {
              const ratio = maxMonthVal > 0 ? val / maxMonthVal : 0;
              const isPeak = val > 0 && idx === model.peakMonthIdx;
              return (
                <div
                  key={idx}
                  className={cn(
                    'flex flex-col justify-between rounded-xl border px-2.5 py-2 transition-colors',
                    isPeak ? 'border-positive/60 bg-positive/15' : val > 0 ? 'border-border/70 bg-muted/25' : 'border-border/40 bg-transparent opacity-60',
                  )}
                >
                  <span className="text-[11px] font-medium text-muted-foreground">{(th ? MONTHS_TH : MONTHS_EN)[idx]}</span>
                  <span className={cn('num mt-1 text-xs font-bold', val > 0 ? 'text-foreground' : 'text-muted-foreground')}>
                    {val > 0 ? `${sym}${compact(toView(val), locale)}` : '–'}
                  </span>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-positive" style={{ width: `${Math.round(ratio * 100)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </MotionCard>
      )}

      {/* Main + Side Interactive Studio Charts */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <MotionCard delay={0.14} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {mainMode === 'calendar'
                ? th
                  ? 'ปฏิทินปันผลรายเดือนแยกตามปี'
                  : 'Monthly Dividend Calendar by Year'
                : th
                  ? 'เส้นโค้งปันผลสะสม (Dividend Snowball)'
                  : 'Cumulative Dividend Snowball'}
            </h2>
            <SegmentedControl
              size="sm"
              value={mainMode}
              onChange={setMainMode}
              options={[
                { value: 'calendar', label: th ? 'ปฏิทินรายเดือน' : 'Calendar' },
                { value: 'snowball', label: th ? 'สะสม Snowball' : 'Snowball' },
              ]}
            />
          </div>
          {model.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {th
                ? 'ยังไม่มีข้อมูลเงินปันผล — นำเข้าใบแจ้งยอดรายเดือน (Monthly Statement) หรือบันทึกปันผลในหน้าภาษี'
                : 'No dividend records yet — import Monthly Statements or add dividends in the Tax page.'}
            </p>
          ) : (
            <AnimatedSwitch viewKey={`${mainMode}-${ccy}-${yearFilter}`}>
              <EChart option={mainChartOption} height={300} label="Monthly Dividends" theme={theme} />
            </AnimatedSwitch>
          )}
        </MotionCard>

        <MotionCard delay={0.16} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {sideMode === 'annual' ? (th ? 'รายปี: รับสุทธิ vs ภาษีหัก' : 'Annual: Net vs WHT') : th ? 'สัดส่วนตามหุ้น' : 'By Ticker'}
            </h2>
            <SegmentedControl
              size="sm"
              value={sideMode}
              onChange={setSideMode}
              options={[
                { value: 'annual', label: th ? 'รายปี' : 'Annual' },
                { value: 'byTicker', label: th ? 'รายหุ้น' : 'Ticker' },
              ]}
            />
          </div>
          {model.years.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">–</p>
          ) : (
            <AnimatedSwitch viewKey={`${sideMode}-${ccy}-${yearFilter}`}>
              <EChart
                option={sideChartOption}
                height={300}
                label="Annual Dividends"
                theme={theme}
                onClick={(p) => {
                  if (sideMode === 'byTicker' && p.name && !p.name.includes(' ') && p.name !== 'อื่นๆ' && p.name !== 'Others') {
                    openTickerDrawer(p.name);
                  }
                }}
              />
            </AnimatedSwitch>
          )}
        </MotionCard>
      </div>

      {/* Per-symbol table */}
      {model.symbolRows.length > 0 && (
        <MotionCard delay={0.18} className="overflow-hidden p-0">
          <div className="border-b px-5 py-3.5">
            <h2 className="text-sm font-semibold">{th ? 'สรุปปันผลแยกตามหุ้น / แหล่งที่มา' : 'Dividends by Ticker / Source'}</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/35 text-xs text-muted-foreground">
                  <th className="px-5 py-2.5 font-medium">{th ? 'หุ้น / แหล่งที่มา' : 'Ticker / Source'}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{th ? 'จำนวนครั้ง' : 'Payouts'}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{th ? 'ภาษีหัก ณ ที่จ่าย' : 'WHT'}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{th ? `รับสุทธิ (${ccy})` : `Net (${ccy})`}</th>
                  <th className="w-36 px-4 py-2.5 font-medium">{th ? 'สัดส่วน' : 'Share'}</th>
                  <th className="px-5 py-2.5 text-right font-medium">YoC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {model.symbolRows.map((r) => (
                  <tr key={r.symbol} className="hover:bg-muted/30">
                    <td className="px-5 py-3 font-semibold">
                      {r.symbol.includes(' ') ? (
                        r.symbol
                      ) : (
                        <button
                          type="button"
                          onClick={() => openTickerDrawer(r.symbol)}
                          className="inline-flex items-center gap-2 hover:text-primary hover:underline"
                        >
                          <TickerLogo symbol={r.symbol} size="sm" />
                          <span>{r.symbol}</span>
                        </button>
                      )}
                    </td>
                    <td className="num px-4 py-3 text-right text-muted-foreground" data-unmasked>
                      {r.count}
                    </td>
                    <td className="num px-4 py-3 text-right text-muted-foreground">{fmtMoney(r.whtTHB)}</td>
                    <td className="num px-4 py-3 text-right font-semibold text-positive">{fmtMoney(r.netTHB)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-positive/80" style={{ width: `${Math.min(100, r.share)}%` }} />
                        </div>
                        <span className="num w-9 text-right text-xs text-muted-foreground" data-unmasked>
                          {r.share.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                    <td className="num px-5 py-3 text-right text-xs text-muted-foreground" data-unmasked>
                      {r.yoc !== null ? `${r.yoc.toFixed(2)}%` : '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </MotionCard>
      )}

      {/* Collapsible Recent Payout Log */}
      {model.items.length > 0 && (
        <Disclosure
          variant="editorial"
          title={th ? `ประวัติการรับปันผลล่าสุด (${model.items.length} รายการ)` : `Recent Dividend Payout Log (${model.items.length})`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 font-medium">{th ? 'วันที่จ่าย' : 'Pay Date'}</th>
                  <th className="py-2 font-medium">{th ? 'หลักทรัพย์' : 'Ticker'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'ก่อนหักภาษี' : 'Gross'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'ภาษีหัก' : 'WHT'}</th>
                  <th className="py-2 text-right font-medium">{th ? 'รับสุทธิ' : 'Net'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {model.items.slice(0, 25).map((it, idx) => (
                  <tr key={`${it.date}-${it.symbol}-${idx}`} className="hover:bg-muted/25">
                    <td className="num py-2 text-muted-foreground">{it.date}</td>
                    <td className="py-2 font-semibold">
                      {it.symbol.includes(' ') ? (
                        it.symbol
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <TickerLogo symbol={it.symbol} size="xs" />
                          <span>{it.symbol}</span>
                        </span>
                      )}
                    </td>
                    <td className="num py-2 text-right text-muted-foreground">{fmtMoney(it.grossTHB)}</td>
                    <td className="num py-2 text-right text-muted-foreground">−{fmtMoney(it.whtTHB)}</td>
                    <td className="num py-2 text-right font-semibold text-positive">{fmtMoney(it.netTHB)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
      )}
    </PageShell>
  );
}
