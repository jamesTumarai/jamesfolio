import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Download, Plus, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from '@/features/tools/usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { OptionModeControl } from '@/components/OptionModeControl';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import { getTickerLogoUri, tickerTooltipTitle, tickerXAxisLabel, tickerYAxisLabel, useLogoVersion } from '@/lib/tickerLogos';
import { CustomSelect } from '@/components/ui/select';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { EChart } from '@/features/dashboard/charts/EChart';
import { treemapCenterLayout, useChartTheme } from '@/features/dashboard/charts/theme';
import { buildCleanDonut } from '@/features/dashboard/charts/donut';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip, tooltipStyle } from '@/features/dashboard/fmt';
import { toast } from '@/components/ui/toast';
import { readPref } from '@/lib/safeStorage';
import { cn } from '@/lib/cn';
import { PriceDate, PriceUpdateButton, StalePriceStrip } from './LatestPrice';

type CurrencyView = 'THB' | 'USD';
type SortKey = 'weight' | 'returnPct' | 'unrealized' | 'value' | 'symbol';
type PnlFilter = 'all' | 'gainers' | 'losers';
type MarketFilter = 'all' | 'OFFSHORE' | 'TH';
type LeftChartMode = 'treemap' | 'donut' | 'costValue';
type RightChartMode = 'pct' | 'amount';

const JOURNAL_KEY = 'jamesfolio.journal.v1';

interface JournalLite {
  tags?: string[];
  note?: string;
}

/** Pick a matte editorial color based on unrealized return % for the Portfolio Treemap. */
function heatColor(pct: number, dark: boolean): string {
  if (pct >= 20) return dark ? '#166534' : '#15803d';
  if (pct >= 8) return dark ? '#15803d' : '#22c55e';
  if (pct > 0) return dark ? '#1f4d3a' : '#4ade80';
  if (pct === 0) return dark ? '#27272a' : '#94a3b8';
  if (pct > -10) return dark ? '#5c2329' : '#f87171';
  return dark ? '#7f1d1d' : '#dc2626';
}

export function HoldingsPage() {
  const locale = usePrefs((s) => s.locale);
  const logoVer = useLogoVersion();
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [ccy, setCcy] = useState<CurrencyView>('THB');
  const [sortBy, setSortBy] = useState<SortKey>('weight');
  const [pnlFilter, setPnlFilter] = useState<PnlFilter>('all');
  const [marketFilter, setMarketFilter] = useState<MarketFilter>('all');
  const [leftChart, setLeftChart] = useState<LeftChartMode>('treemap');
  const [rightChart, setRightChart] = useState<RightChartMode>('pct');
  const [barLimit, setBarLimit] = useState<'12' | '24' | 'all'>('12');
  const [query, setQuery] = useState('');

  const journals = useMemo(() => readPref<Record<string, JournalLite>>(JOURNAL_KEY, {}), []);

  const fx = data.latestFx || 34;
  const sym = ccy === 'THB' ? '฿' : '$';
  const toView = (thbVal: number) => (ccy === 'THB' ? thbVal : thbVal / fx);

  const hasThai = useMemo(() => data.positions.some((p) => p.market === 'TH'), [data.positions]);

  const summary = useMemo(() => {
    const valTHB = data.totalValueTHB;
    const costTHB = data.totalCostTHB;
    const unrealTHB = valTHB - costTHB;
    const unrealPct = costTHB > 0 ? (unrealTHB / costTHB) * 100 : 0;
    const gainers = data.positions.filter((p) => p.unrealizedTHB > 0).length;
    const losers = data.positions.filter((p) => p.unrealizedTHB < 0).length;
    const top3Weight = data.positions.slice(0, 3).reduce((s, p) => s + p.weight, 0);
    const totalReturnTHB = unrealTHB + data.totalRealizedTHB + data.totalDividendsTHB;
    return { valTHB, costTHB, unrealTHB, unrealPct, gainers, losers, top3Weight, totalReturnTHB };
  }, [data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.positions
      .filter((p) => {
        if (q && !p.symbol.toLowerCase().includes(q)) return false;
        if (marketFilter !== 'all' && p.market !== marketFilter) return false;
        if (pnlFilter === 'gainers' && p.unrealizedTHB <= 0) return false;
        if (pnlFilter === 'losers' && p.unrealizedTHB >= 0) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'symbol') return a.symbol.localeCompare(b.symbol);
        if (sortBy === 'returnPct') return b.unrealizedPct - a.unrealizedPct;
        if (sortBy === 'unrealized') return b.unrealizedTHB - a.unrealizedTHB;
        if (sortBy === 'value') return b.valueTHB - a.valueTHB;
        return b.weight - a.weight;
      });
  }, [data.positions, query, marketFilter, pnlFilter, sortBy]);

  const fmtVal = (v: number) =>
    `${sym}${v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fmtSigned = (v: number) => `${v >= 0 ? '+' : '−'}${fmtVal(Math.abs(v))}`;

  const exportCsv = () => {
    const header = ['Symbol', 'Market', 'Units', 'AvgCost', 'LastPrice', 'Currency', 'CostBasisTHB', 'MarketValueTHB', 'UnrealizedTHB', 'ReturnPct', 'WeightPct'];
    const lines = [
      header.join(','),
      ...rows.map((p) =>
        [
          p.symbol,
          p.market,
          p.units.toFixed(6),
          p.avgCostCcy.toFixed(4),
          p.priceCcy.toFixed(4),
          p.currency,
          p.costBasisTHB.toFixed(2),
          p.valueTHB.toFixed(2),
          p.unrealizedTHB.toFixed(2),
          p.unrealizedPct.toFixed(2),
          p.weight.toFixed(2),
        ].join(','),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jamesfolio-holdings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(th ? `ส่งออก CSV ${rows.length} หลักทรัพย์แล้ว` : `Exported ${rows.length} holdings to CSV`);
  };

  const leftChartOption = useMemo<ChartOption>(() => {
    if (leftChart === 'treemap') {
      const rich: Record<string, Record<string, unknown>> = {
        symLg: { fontSize: 34, fontWeight: 800, color: '#ffffff', lineHeight: 46, align: 'center' },
        metaLg: { fontSize: 15, fontWeight: 600, color: 'rgba(255,255,255,0.9)', lineHeight: 22, align: 'center' },
        symMd: { fontSize: 22, fontWeight: 800, color: '#ffffff', lineHeight: 30, align: 'center' },
        metaMd: { fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.88)', lineHeight: 18, align: 'center' },
        symSm: { fontSize: 15, fontWeight: 700, color: '#ffffff', lineHeight: 22, align: 'center', verticalAlign: 'middle' },
        metaSm: { fontSize: 11, color: 'rgba(255,255,255,0.84)', lineHeight: 16, align: 'center' },
        symXs: { fontSize: 12.5, fontWeight: 700, color: '#ffffff', lineHeight: 18, align: 'center' },
      };
      const iconKey = new Map<string, string>();
      data.positions.forEach((p, idx) => {
        if (p.weight >= 8) {
          const k = `tm${idx}`;
          const sz = p.weight >= 35 ? 42 : p.weight >= 14 ? 28 : 16;
          iconKey.set(p.symbol, k);
          rich[k] = {
            width: sz,
            height: sz,
            align: 'center',
            verticalAlign: 'middle',
            backgroundColor: { image: getTickerLogoUri(p.symbol) },
          };
        }
      });
      return {
        tooltip: {
          ...tooltipStyle(theme),
          formatter: (info: { name?: string; data?: { value?: number; weight?: number; ret?: number; unreal?: number } }) => {
            const d = info.data;
            if (!d) return '';
            const ret = d.ret ?? 0;
            const unreal = d.unreal ?? 0;
            const sign = ret >= 0 ? '+' : '';
            return [
              tickerTooltipTitle(info.name ?? ''),
              `${th ? 'มูลค่า' : 'Value'}: <b>${sym}${money(d.value ?? 0, locale, 0)}</b> (${(d.weight ?? 0).toFixed(1)}%)`,
              `${th ? 'กำไร/ขาดทุน' : 'Unrealized'}: <span style="color:${ret >= 0 ? theme.positive : theme.negative}">${unreal >= 0 ? '+' : '−'}${sym}${money(Math.abs(unreal), locale, 0)} (${sign}${ret.toFixed(1)}%)</span>`,
            ].join('<br/>');
          },
        },
        series: [
          {
            type: 'treemap',
            left: 2,
            right: 2,
            top: 4,
            bottom: 4,
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            itemStyle: { borderColor: theme.card, borderWidth: 2, gapWidth: 2, borderRadius: 8 },
            labelLayout: treemapCenterLayout(rich),
            label: {
              show: true,
              position: 'inside',
              align: 'center',
              verticalAlign: 'middle',
              padding: [0, 4],
              color: '#f8fafc',
              formatter: (p: { name?: string; data?: { weight?: number; ret?: number } }) => {
                const nm = p.name ?? '';
                const lbl = formatOptionLabel(nm, true);
                const w = p.data?.weight ?? 0;
                const r = p.data?.ret ?? 0;
                const meta = `${w.toFixed(1)}% · ${r >= 0 ? '+' : ''}${r.toFixed(1)}%`;
                const ik = iconKey.get(nm);
                if (w >= 35) return `${ik ? `{${ik}|}\n` : ''}{symLg|${lbl}}\n{metaLg|${meta}}`;
                if (w >= 14) return `${ik ? `{${ik}|}\n` : ''}{symMd|${lbl}}\n{metaMd|${meta}}`;
                if (w >= 8) return `${ik ? `{${ik}|} ` : ''}{symSm|${lbl}}\n{metaSm|${meta}}`;
                if (w >= 5) return `{symSm|${lbl}}\n{metaSm|${w.toFixed(1)}%}\n{metaSm|${r >= 0 ? '+' : ''}${r.toFixed(1)}%}`;
                return `{symXs|${lbl}}`;
              },
              rich,
            },
            data: data.positions.map((p) => ({
              name: p.symbol,
              value: Math.max(1, Math.round(toView(p.valueTHB))),
              weight: p.weight,
              ret: p.unrealizedPct,
              unreal: toView(p.unrealizedTHB),
              itemStyle: { color: heatColor(p.unrealizedPct, theme.dark) },
            })),
          },
        ],
      };
    }

    if (leftChart === 'costValue') {
      const top8 = data.positions.slice(0, 8);
      return {
        tooltip: {
          ...shadowTooltip(theme),
          valueFormatter: (v: number) => `${sym}${money(v, locale, 0)}`,
        },
        legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
        grid: { left: 8, right: 14, top: 34, bottom: 26, containLabel: true },
        xAxis: {
          type: 'category',
          data: top8.map((p) => p.symbol),
          ...axisStyle(theme),
          axisLabel: tickerXAxisLabel(
            top8.map((p) => p.symbol),
            theme.fg,
          ),
          splitLine: { show: false },
        },
        yAxis: {
          type: 'value',
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: number) => `${sym}${compact(v, locale)}`),
        },
        series: [
          {
            name: th ? 'ต้นทุน' : 'Cost Basis',
            type: 'bar',
            barMaxWidth: 18,
            itemStyle: { color: theme.muted, borderRadius: [5, 5, 0, 0] },
            data: top8.map((p) => Math.round(toView(p.costBasisTHB))),
          },
          {
            name: th ? 'มูลค่าตลาด' : 'Market Value',
            type: 'bar',
            barMaxWidth: 18,
            itemStyle: { color: theme.primary, borderRadius: [5, 5, 0, 0] },
            data: top8.map((p) => Math.round(toView(p.valueTHB))),
          },
        ],
      };
    }

    // Donut view
    const top = data.positions.slice(0, 6);
    const restVal = data.positions.slice(6).reduce((s, p) => s + p.valueTHB, 0);
    const pieData = [
      ...top.map((p) => ({ name: p.symbol, value: Math.round(toView(p.valueTHB)) })),
      ...(restVal > 0 ? [{ name: th ? 'อื่นๆ' : 'Others', value: Math.round(toView(restVal)) }] : []),
    ];
    return buildCleanDonut({
      data: pieData,
      theme,
      centerText: `${sym}${compact(toView(summary.valTHB), locale)}`,
      centerSubtext: `${data.positions.length} ${th ? 'หุ้น' : 'stocks'}`,
      formatValue: (v) => `${sym}${money(v, locale, 0)}`,
      tickerLogos: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftChart, data.positions, summary.valTHB, ccy, fx, theme, locale, th, logoVer]);

  const rightChartOption = useMemo<ChartOption>(() => {
    const isPct = rightChart === 'pct';
    const fullSorted = [...data.positions].sort((a, b) =>
      isPct ? a.unrealizedPct - b.unrealizedPct : a.unrealizedTHB - b.unrealizedTHB,
    );
    const sorted = (() => {
      if (barLimit === 'all') return fullSorted;
      const cap = Number(barLimit);
      if (fullSorted.length <= cap) return fullSorted;
      const half = Math.floor(cap / 2);
      return [...fullSorted.slice(0, half), ...fullSorted.slice(-half)];
    })();
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) =>
          isPct ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` : `${v >= 0 ? '+' : '−'}${sym}${money(Math.abs(v), locale, 0)}`,
      },
      grid: { left: 8, right: 56, top: 10, bottom: 20, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => (isPct ? `${v}%` : `${sym}${compact(v, locale)}`)),
      },
      yAxis: {
        type: 'category',
        data: sorted.map((p) => p.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          sorted.map((p) => p.symbol),
          theme.fg,
        ),
        splitLine: { show: false },
      },
      series: [
        {
          name: isPct ? (th ? 'ผลตอบแทน (%)' : 'Return (%)') : th ? `กำไร/ขาดทุน (${ccy})` : `P&L (${ccy})`,
          type: 'bar',
          barMaxWidth: 16,
          label: {
            show: true,
            position: 'right',
            color: theme.muted,
            fontSize: 10,
            formatter: (p: { value?: unknown }) => {
              const v = Number(p.value ?? 0);
              return isPct ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` : `${v >= 0 ? '+' : '−'}${sym}${compact(Math.abs(v), locale)}`;
            },
          },
          data: sorted.map((p) => {
            const val = isPct ? Number(p.unrealizedPct.toFixed(1)) : Math.round(toView(p.unrealizedTHB));
            return {
              value: val,
              itemStyle: {
                color: val >= 0 ? theme.positive : theme.negative,
                borderRadius: val >= 0 ? [0, 5, 5, 0] : [5, 0, 0, 5],
              },
            };
          }),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightChart, barLimit, data.positions, ccy, fx, theme, th, locale, logoVer]);

  const gainShare = data.positions.length > 0 ? (summary.gainers / data.positions.length) * 100 : 0;

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'พอร์ตหุ้นที่ถืออยู่' : 'Holdings & Performance Matrix'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'แผนที่สัดส่วน ต้นทุน และผลตอบแทนรายหลักทรัพย์ — คลิกกราฟหรือแถวหุ้นเพื่อเปิดหน้าเจาะลึกและจดโน้ต'
              : 'Portfolio heatmap, cost vs market value, and per-ticker P&L — click any tile or row to inspect.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.hasOptions && <OptionModeControl />}
          <SegmentedControl
            size="sm"
            value={ccy}
            onChange={setCcy}
            ariaLabel={th ? 'สกุลเงิน' : 'Currency'}
            options={[
              { value: 'THB', label: 'THB (฿)' },
              { value: 'USD', label: 'USD ($)' },
            ]}
          />
          <PriceUpdateButton data={data} locale={locale} />
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 bg-transparent px-3.5 text-xs font-semibold text-foreground transition hover:border-foreground/25 hover:bg-muted/50"
          >
            <Download className="size-3.5" aria-hidden />
            CSV
          </button>
          <Link
            to="/tools/manual"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition hover:brightness-105"
          >
            <Plus className="size-3.5" aria-hidden />
            {th ? 'เพิ่มรายการ' : 'Add Trade'}
          </Link>
        </div>
      </div>

      <StalePriceStrip data={data} locale={locale} />

      {/* Asymmetric Bento KPI Row */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <MotionCard delay={0.02} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'มูลค่าพอร์ตปัจจุบัน' : 'Market Value'}</p>
            <p className="num mt-1 text-3xl font-extrabold tracking-tight">
              <AnimatedNumber value={toView(summary.valTHB)} format={fmtVal} />
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={cn(
                  'num inline-flex items-center rounded-full px-2.5 py-0.5 font-bold',
                  summary.unrealTHB >= 0 ? 'bg-positive/12 text-positive' : 'bg-negative/12 text-negative',
                )}
                data-unmasked
              >
                {summary.unrealPct >= 0 ? '+' : ''}
                {summary.unrealPct.toFixed(2)}%
              </span>
              <span className="num text-muted-foreground">
                {th ? 'ต้นทุน' : 'Cost'} {fmtVal(toView(summary.costTHB))}
              </span>
            </div>
          </div>
          <div className="mt-3.5 border-t border-border/50 pt-2.5">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="bg-primary/80"
                style={{ width: `${summary.valTHB > 0 ? Math.min(100, (summary.costTHB / summary.valTHB) * 100) : 100}%` }}
              />
              <span className="flex-1 bg-positive/85" />
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.05} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'กำไร/ขาดทุนที่ยังไม่ขาย' : 'Unrealized P&L'}</p>
            <p
              className={cn(
                'num mt-1 text-2xl font-bold tracking-tight',
                summary.unrealTHB >= 0 ? 'text-positive' : 'text-negative',
              )}
            >
              <AnimatedNumber value={toView(summary.unrealTHB)} format={fmtSigned} />
            </p>
            <p className="num mt-1 flex items-center gap-2 text-xs text-muted-foreground" data-unmasked>
              <span className="inline-flex items-center gap-0.5 text-positive">
                <TrendingUp className="size-3" aria-hidden /> {summary.gainers} {th ? 'บวก' : 'up'}
              </span>
              <span className="inline-flex items-center gap-0.5 text-negative">
                <TrendingDown className="size-3" aria-hidden /> {summary.losers} {th ? 'ลบ' : 'down'}
              </span>
            </p>
          </div>
          <div className="mt-3.5 border-t border-border/50 pt-2.5">
            <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted">
              <span className="rounded-full bg-positive/80" style={{ width: `${gainShare}%` }} />
              <span className="flex-1 rounded-full bg-negative/40" />
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.08} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'กำไรขายแล้ว + ปันผลสุทธิ' : 'Realized + Net Dividends'}</p>
            <p
              className={cn(
                'num mt-1 text-2xl font-bold tracking-tight',
                data.totalRealizedTHB + data.totalDividendsTHB >= 0 ? 'text-positive' : 'text-negative',
              )}
            >
              {fmtSigned(toView(data.totalRealizedTHB + data.totalDividendsTHB))}
            </p>
            <p className="num mt-1 text-xs text-muted-foreground">
              {th ? 'ขายแล้ว' : 'Realized'}: {fmtVal(toView(data.totalRealizedTHB))} · {th ? 'ปันผล' : 'Div'}:{' '}
              {fmtVal(toView(data.totalDividendsTHB))}
            </p>
          </div>
          <div className="mt-3.5 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
            {th ? 'ผลตอบแทนรวมทุกทาง' : 'Total cumulative gain'}:{' '}
            <span className={cn('num font-semibold', summary.totalReturnTHB >= 0 ? 'text-positive' : 'text-negative')}>
              {fmtSigned(toView(summary.totalReturnTHB))}
            </span>
          </div>
        </MotionCard>

        <MotionCard delay={0.11} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'ความกระจุกตัวพอร์ต' : 'Portfolio Concentration'}</p>
            <p className="num mt-1 text-2xl font-bold tracking-tight" data-unmasked>
              {data.positions.length} <span className="text-sm font-medium text-muted-foreground">{th ? 'หลักทรัพย์' : 'tickers'}</span>
            </p>
            <p className="num mt-1 text-xs text-muted-foreground" data-unmasked>
              {data.positions[0]
                ? `Top 1: ${data.positions[0].symbol} (${data.positions[0].weight.toFixed(1)}%) · Top 3: ${summary.top3Weight.toFixed(0)}%`
                : '–'}
            </p>
          </div>
          <div className="mt-3.5 border-t border-border/50 pt-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn('h-full rounded-full', summary.top3Weight > 65 ? 'bg-warn' : 'bg-primary/80')}
                style={{ width: `${Math.min(100, summary.top3Weight)}%` }}
              />
            </div>
          </div>
        </MotionCard>
      </div>

      {/* Options Summary Strip (auto-shown when US Option contracts exist in ledger) */}
      {data.hasOptions && (
        <MotionCard delay={0.115} className="flex flex-wrap items-center justify-between gap-3 border-amber-500/30 bg-amber-500/[0.05] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-bold text-amber-500">
              {th ? 'สรุปสัญญา Option' : 'US Options Summary'}
            </span>
            <span className="num text-muted-foreground" data-unmasked>
              {th ? 'เทรดทั้งหมด' : 'Traded'}: <b className="text-foreground">{data.optionSummary.totalContractsTraded}</b>{' '}
              ({data.optionSummary.callCount}C / {data.optionSummary.putCount}P)
            </span>
            {data.optionSummary.expiredContracts > 0 && (
              <span className="num text-negative" data-unmasked>
                {th
                  ? `หมดอายุ ${data.optionSummary.expiredContracts} สัญญา (ตีมูลค่า ฿0 อัตโนมัติ)`
                  : `${data.optionSummary.expiredContracts} expired (valued at ฿0)`}
              </span>
            )}
            <span className="num text-muted-foreground">
              {th ? 'กำไรขายแล้ว' : 'Realized'}:{' '}
              <b className={data.optionSummary.realizedTHB >= 0 ? 'text-positive' : 'text-negative'}>
                {fmtSigned(toView(data.optionSummary.realizedTHB))}
              </b>
            </span>
          </div>
          <span className="text-[11px] text-muted-foreground">
            {th
              ? 'สลับโหมดด้านบนเพื่อ รวม Option / ซ่อน Option / ดูแยกทุกสัญญา'
              : 'Use the toggle above to group, hide, or inspect individual contracts'}
          </span>
        </MotionCard>
      )}

      {/* Interactive Dual Visual Analytics Studio */}
      {!data.loading && data.positions.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <MotionCard delay={0.12} className="flex flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {leftChart === 'treemap'
                  ? th
                    ? 'แผนที่พอร์ต (ขนาด = สัดส่วน, สี = ผลตอบแทน)'
                    : 'Portfolio Heatmap (Size = Weight, Color = Return)'
                  : leftChart === 'costValue'
                    ? th
                      ? 'ต้นทุน vs มูลค่าตลาด (Top 8)'
                      : 'Cost Basis vs Market Value (Top 8)'
                    : th
                      ? 'สัดส่วนพอร์ตตามหลักทรัพย์'
                      : 'Portfolio Allocation'}
              </h2>
              <SegmentedControl
                size="sm"
                value={leftChart}
                onChange={setLeftChart}
                options={[
                  { value: 'treemap', label: 'Treemap' },
                  { value: 'donut', label: th ? 'โดนัท' : 'Donut' },
                  { value: 'costValue', label: th ? 'ทุน/ตลาด' : 'Cost/Val' },
                ]}
              />
            </div>
            <AnimatedSwitch viewKey={`${leftChart}-${ccy}`} className="flex flex-1 flex-col">
              <EChart
                option={leftChartOption}
                height={295}
                fill
                label="Holdings Breakdown"
                theme={theme}
                onClick={(p) => {
                  if (p.name && p.name !== 'อื่นๆ' && p.name !== 'Others') openTickerDrawer(p.name);
                }}
              />
            </AnimatedSwitch>
          </MotionCard>

          <MotionCard delay={0.14} className="flex flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {rightChart === 'pct'
                  ? th
                    ? 'ผลตอบแทนที่ยังไม่ขายรายตัว (%)'
                    : 'Unrealized Return by Ticker (%)'
                  : th
                    ? `กำไร/ขาดทุนเป็นจำนวนเงิน (${ccy})`
                    : `Unrealized P&L Amount (${ccy})`}
              </h2>
              <div className="flex items-center gap-1.5">
                {data.positions.length > 12 && (
                  <SegmentedControl
                    size="sm"
                    value={barLimit}
                    onChange={setBarLimit}
                    options={[
                      { value: '12', label: 'Top 12' },
                      { value: '24', label: 'Top 24' },
                      { value: 'all', label: th ? 'ทั้งหมด' : 'All' },
                    ]}
                  />
                )}
                <SegmentedControl
                  size="sm"
                  value={rightChart}
                  onChange={setRightChart}
                  options={[
                    { value: 'pct', label: '%' },
                    { value: 'amount', label: sym },
                  ]}
                />
              </div>
            </div>
            <AnimatedSwitch viewKey={`${rightChart}-${barLimit}-${ccy}`}>
              <EChart
                option={rightChartOption}
                height={Math.max(295, (barLimit === 'all' ? data.positions.length : Math.min(data.positions.length, Number(barLimit))) * 24 + 30)}
                label="Holdings Return"
                theme={theme}
                onClick={(p) => {
                  if (p.name) openTickerDrawer(p.name);
                }}
              />
            </AnimatedSwitch>
          </MotionCard>
        </div>
      )}

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={th ? 'ค้นหาชื่อหุ้น...' : 'Filter ticker...'}
              className="h-10 w-48 rounded-xl border bg-card pr-3 pl-9 text-sm"
            />
          </div>
          {hasThai && (
            <SegmentedControl
              size="sm"
              value={marketFilter}
              onChange={setMarketFilter}
              options={[
                { value: 'all', label: th ? 'ทุกตลาด' : 'All' },
                { value: 'OFFSHORE', label: 'US' },
                { value: 'TH', label: 'SET' },
              ]}
            />
          )}
          <SegmentedControl
            size="sm"
            value={pnlFilter}
            onChange={setPnlFilter}
            ariaLabel={th ? 'กรองสถานะกำไร' : 'Filter P&L'}
            options={[
              { value: 'all', label: th ? 'ทั้งหมด' : 'All' },
              { value: 'gainers', label: th ? 'กำไร (+)' : 'Gainers' },
              { value: 'losers', label: th ? 'ขาดทุน (−)' : 'Losers' },
            ]}
          />
        </div>

        <CustomSelect
          value={sortBy}
          onValueChange={(v) => setSortBy(v as SortKey)}
          aria-label={th ? 'เรียงลำดับ' : 'Sort by'}
          className="h-10 min-w-[190px]"
          options={[
            { value: 'weight', label: th ? 'เรียงตามน้ำหนักพอร์ต' : 'Sort: Weight' },
            { value: 'value', label: th ? 'เรียงตามมูลค่าตลาด' : 'Sort: Market Value' },
            { value: 'returnPct', label: th ? 'เรียงตาม % ผลตอบแทน' : 'Sort: Return %' },
            { value: 'unrealized', label: th ? 'เรียงตามกำไรเป็นเงิน' : 'Sort: Unrealized P&L' },
            { value: 'symbol', label: th ? 'เรียงตามชื่อหุ้น (A–Z)' : 'Sort: Symbol (A–Z)' },
          ]}
        />
      </div>

      {/* Desktop Holdings Table */}
      <MotionCard delay={0.14} className="hidden overflow-hidden p-0 md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/35 text-xs text-muted-foreground">
                <th className="px-5 py-3 font-medium">{th ? 'หลักทรัพย์' : 'Ticker'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'จำนวนหุ้น' : 'Shares'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'ต้นทุนเฉลี่ย' : 'Avg Cost'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'ราคาล่าสุด' : 'Last Price'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'ต้นทุนรวม' : 'Cost Basis'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'มูลค่าตลาด' : 'Market Value'}</th>
                <th className="px-4 py-3 text-right font-medium">{th ? 'กำไร/ขาดทุน' : 'Unrealized P&L'}</th>
                <th className="w-36 px-5 py-3 font-medium">{th ? 'น้ำหนักพอร์ต' : 'Weight'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((p) => {
                const pSym = p.currency === 'THB' ? '฿' : '$';
                const tags = journals[p.symbol]?.tags ?? [];
                const valShown = toView(p.valueTHB);
                const costShown = toView(p.costBasisTHB);
                const unrealShown = toView(p.unrealizedTHB);
                return (
                  <tr
                    key={`${p.market}-${p.symbol}`}
                    onClick={() => openTickerDrawer(p.symbol)}
                    className="group cursor-pointer transition-colors hover:bg-muted/35"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <TickerLogo symbol={p.symbol} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-foreground group-hover:text-primary">
                              {formatOptionLabel(p.symbol, true)}
                            </span>
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              {p.instrument === 'OPTION' ? 'OPT' : p.market === 'TH' ? 'SET' : 'US'}
                            </span>
                            {p.expired && (
                              <span className="rounded-md bg-negative/15 px-1.5 py-0.5 text-[10px] font-semibold text-negative">
                                {th ? 'หมดอายุ' : 'Expired'}
                              </span>
                            )}
                            {tags.slice(0, 2).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                              >
                                {tag}
                              </span>
                            ))}
                            <ArrowUpRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="num px-4 py-3.5 text-right">
                      <div>{p.units.toLocaleString(locale, { maximumFractionDigits: 6 })}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {p.buyCount} {th ? 'ไม้' : 'buys'}
                      </div>
                    </td>
                    <td className="num px-4 py-3.5 text-right text-muted-foreground">
                      {pSym}
                      {p.avgCostCcy.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="num px-4 py-3.5 text-right font-medium">
                      {pSym}
                      {p.priceCcy.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      <PriceDate p={p} locale={locale} />
                    </td>
                    <td className="num px-4 py-3.5 text-right text-muted-foreground">{fmtVal(costShown)}</td>
                    <td className="num px-4 py-3.5 text-right font-semibold">{fmtVal(valShown)}</td>
                    <td className="num px-4 py-3.5 text-right">
                      <div className={cn('font-semibold', unrealShown >= 0 ? 'text-positive' : 'text-negative')}>
                        {fmtSigned(unrealShown)}
                      </div>
                      <span
                        className={cn(
                          'inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
                          p.unrealizedPct >= 0 ? 'bg-positive/12 text-positive' : 'bg-negative/12 text-negative',
                        )}
                        data-unmasked
                      >
                        {p.unrealizedPct >= 0 ? '+' : ''}
                        {p.unrealizedPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="num font-semibold" data-unmasked>
                            {p.weight.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-300"
                            style={{ width: `${Math.min(100, p.weight)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </MotionCard>

      {/* Mobile Holdings Cards */}
      <div className="space-y-2.5 md:hidden">
        {rows.map((p) => {
          const valShown = toView(p.valueTHB);
          const unrealShown = toView(p.unrealizedTHB);
          return (
            <button
              key={`${p.market}-${p.symbol}`}
              type="button"
              onClick={() => openTickerDrawer(p.symbol)}
              className="flex w-full items-center justify-between gap-3 rounded-card border bg-card p-4 text-left transition-colors active:bg-muted/60"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <TickerLogo symbol={p.symbol} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-base font-bold">{formatOptionLabel(p.symbol, true)}</span>
                    <span className="num rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium" data-unmasked>
                      {p.weight.toFixed(1)}%
                    </span>
                  </div>
                  <p className="num mt-0.5 text-xs text-muted-foreground">
                    {p.units.toLocaleString(locale, { maximumFractionDigits: 4 })} · avg{' '}
                    {p.currency === 'THB' ? '฿' : '$'}
                    {p.avgCostCcy.toFixed(2)}
                  </p>
                  <PriceDate p={p} locale={locale} />
                </div>
              </div>
              <div className="text-right">
                <p className="num font-bold">{fmtVal(valShown)}</p>
                <p
                  className={cn(
                    'num text-xs font-semibold',
                    unrealShown >= 0 ? 'text-positive' : 'text-negative',
                  )}
                >
                  {fmtSigned(unrealShown)} ({p.unrealizedPct >= 0 ? '+' : ''}
                  {p.unrealizedPct.toFixed(1)}%)
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </PageShell>
  );
}
