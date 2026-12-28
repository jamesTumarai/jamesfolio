import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PriceBadge } from '../PriceSource';
import { ChartCard } from '../ChartCard';
import { EChart } from '../charts/EChart';
import { DualDonutLegend } from '../charts/donut';
import { CapitalBulletCard } from '../charts/CapitalBullet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { formatOptionLabel } from '@/domain/options';
import { tickerTooltipTitle, tickerYAxisLabel, useLogoVersion } from '@/lib/tickerLogos';
import {
  axisLabelFmt,
  axisStyle,
  chartHeight,
  compact,
  currencySymbol,
  money,
  monthLabel,
  pct,
  shadowTooltip,
  tooltipStyle,
} from '../fmt';
import { sectorColor } from '@/features/colors/tickerColors';
import type { AssetType } from '../assetType';
import { colorOf, topAndBottom, useSectorName, type WidgetProps } from './types';
import { openTickerDrawer } from '@/app/tickerDrawerStore';

/**
 * Profit and trading-behaviour charts computed offline from the cost lots (model `pnl`). Unrealized figures are
 * valued with the latest monthly statement price or the last own trade price; a badge always says which.
 */

const TOP = 12;
/** The scatter's y axis is cut here; points beyond sit on the edge (a 10× winner would flatten everything else). */
const Y_MIN = -1;
const Y_MAX = 3;

const signColor = (theme: WidgetProps['theme'], v: number) => (v >= 0 ? theme.positive : theme.negative);

/** Who made money and who lost it: realized + unrealized per ticker, the best and the worst 12. */
export function TickerPnlWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const logoVer = useLogoVersion();
  const sym = currencySymbol(m.currency);
  const all = m.pnl.tickers;
  const rows = useMemo(() => topAndBottom(all, TOP), [all]);
  const option = useMemo(
    () => ({
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${sym}${money(v, locale)}`,
      },
      legend: { top: 0, textStyle: { color: theme.fg } },
      grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)),
      },
      yAxis: {
        type: 'category',
        data: rows.map((r) => r.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          rows.map((r) => r.symbol),
          theme.fg,
        ),
      },
      series: [
        {
          name: t('dash.pnl.realized'),
          type: 'bar',
          stack: 'pnl',
          data: rows.map((r) => r.realized),
          itemStyle: { color: theme.primary },
        },
        {
          name: t('dash.pnl.unrealized'),
          type: 'bar',
          stack: 'pnl',
          data: rows.map((r) => r.unrealized),
          itemStyle: { color: theme.accent },
        },
      ],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, theme, locale, sym, t, logoVer],
  );
  return (
    <ChartCard
      id="ticker-pnl"
      title={t('dash.pnl.tickers.title')}
      info={t('dash.pnl.tickers.info')}
      empty={all.length === 0 ? t('dash.empty.noHoldings') : null}
      extra={<PriceBadge prices={m.pnl.prices} locale={locale} />}
      table={() => ({
        columns: [t('dash.col.symbol'), t('dash.pnl.realized'), t('dash.pnl.unrealized'), t('dash.pnl.total')],
        rows: all.map((r) => [
          r.symbol,
          money(r.realized, locale),
          money(r.unrealized, locale),
          money(r.total, locale),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={Math.max(chartHeight(phone, 300), rows.length * 26 + 44)}
          fill
          label={t('dash.pnl.tickers.title')}
          theme={theme}
          onClick={(p) => {
            if (p.name) openTickerDrawer(p.name);
          }}
          testId="chart-ticker-pnl"
        />
      )}
    </ChartCard>
  );
}

/** Per ticker: money put in against sales plus value held now, at offline prices (or fetched ones where newer). */
export function CapitalBackWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  return (
    <CapitalBulletCard
      all={m.pnl.capital}
      id="capital-back"
      title={t('dash.pnl.capitalBack.title')}
      info={t('dash.pnl.capitalBack.info')}
      testId="chart-capital-back"
      theme={theme}
      locale={locale}
      phone={phone}
      sym={currencySymbol(m.currency)}
      extra={<PriceBadge prices={m.pnl.prices} locale={locale} />}
    />
  );
}

/** Horizontal bars of a return per label, coloured by sign (the chart body shared by the theme and held returns). */
function returnBars(theme: WidgetProps['theme'], locale: WidgetProps['locale'], labels: string[], returns: number[]) {
  return {
    grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
    xAxis: {
      type: 'value',
      ...axisStyle(theme),
      axisLabel: axisLabelFmt(theme, (v: number) => pct(v, locale, 0)),
    },
    yAxis: { type: 'category', data: labels, ...axisStyle(theme) },
    series: [{ type: 'bar', data: returns.map((value) => ({ value, itemStyle: { color: signColor(theme, value) } })) }],
  };
}

/** Return per theme (sector): total P&L ÷ money bought in it. */
export function ThemeReturnWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const name = useSectorName();
  const rows = useMemo(
    () => m.pnl.themes.filter((x) => x.returnPct !== null).sort((a, b) => a.returnPct! - b.returnPct!),
    [m.pnl.themes],
  );
  const option = useMemo(
    () => ({
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { dataIndex: number }) => {
          const r = rows[p.dataIndex]!;
          return `${name(r.name)}<br/>${pct(r.returnPct, locale)} · ${currencySymbol(m.currency)}${money(r.total, locale)}`;
        },
      },
      ...returnBars(
        theme,
        locale,
        rows.map((r) => name(r.name)),
        rows.map((r) => r.returnPct!),
      ),
    }),
    [rows, theme, locale, name, m.currency],
  );
  return (
    <ChartCard
      id="theme-return"
      title={t('dash.pnl.themeReturn.title')}
      info={t('dash.pnl.themeReturn.info')}
      extra={<PriceBadge prices={m.pnl.prices} locale={locale} />}
      empty={rows.length === 0 ? t('dash.empty.noBuys') : null}
      table={() => ({
        columns: [t('dash.pnl.theme'), t('dash.pnl.bought'), t('dash.pnl.total'), t('dash.pnl.return')],
        rows: rows.map((r) => [
          name(r.name),
          money(r.bought, locale),
          money(r.total, locale),
          pct(r.returnPct, locale),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={Math.max(chartHeight(phone, 260), rows.length * 26 + 20)}
          fill
          label={t('dash.pnl.themeReturn.title')}
          theme={theme}
          testId="chart-theme-return"
        />
      )}
    </ChartCard>
  );
}

/** Fixed slot in the colour-blind-safe palette per asset type, so a type keeps its colour across filters. */
const TYPE_SLOT: Record<AssetType, number> = { STOCK: 0, FUND: 2, TH_STOCK: 1, OPTION: 3 };

/** Asset allocation: what is held now, by value, per asset type and per sector (two donuts). */
export function ThemeWeightWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const name = useSectorName();
  const rows = useMemo(() => m.pnl.themes.filter((x) => x.value > 0), [m.pnl.themes]);
  const types = m.pnl.assetTypes;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const typeName = useCallback((k: AssetType) => t(`dash.pnl.themeWeight.type.${k}`), [t]);
  const typeData = useMemo(
    () =>
      types.map((r) => ({
        name: typeName(r.name),
        value: r.value,
        color: theme.palette[TYPE_SLOT[r.name]]!,
      })),
    [types, typeName, theme.palette],
  );
  const sectorData = useMemo(
    () => rows.map((r) => ({ name: name(r.name), value: r.value, color: sectorColor(r.name) })),
    [rows, name],
  );
  const option = useMemo(() => {
    const at = (i: 0 | 1): [string, string] => [i ? '75%' : '25%', '58%'];
    const topOf = (arr: { name: string; value: number }[]) => {
      const sum = arr.reduce((s, d) => s + d.value, 0);
      const top = [...arr].sort((a, b) => b.value - a.value)[0];
      if (!top || sum <= 0) return null;
      return { name: top.name, ratio: top.value / sum };
    };
    const pie = (data: { name: string; value: number; color: string }[], center: [string, string]) => ({
      type: 'pie',
      radius: phone ? ['48%', '70%'] : ['52%', '76%'],
      center,
      padAngle: 1.5,
      animationType: 'expansion',
      animationEasing: 'cubicOut',
      animationDuration: 780,
      animationDurationUpdate: 450,
      itemStyle: { borderColor: theme.card, borderWidth: 2, borderRadius: 5 },
      emphasis: { scale: true, scaleSize: 4 },
      label: { show: false },
      labelLine: { show: false },
      data: data.map((d) => ({ name: d.name, value: d.value, itemStyle: { color: d.color } })),
    });
    const heading = (text: string, i: 0 | 1) => ({
      text,
      left: at(i)[0],
      top: 2,
      textAlign: 'center',
      textStyle: { color: theme.muted, fontSize: 12, fontWeight: 600 },
    });
    const centerStat = (arr: { name: string; value: number }[], i: 0 | 1) => {
      const top = topOf(arr);
      if (!top) return [];
      return [
        {
          text: pct(top.ratio, locale, 1),
          subtext: top.name,
          left: at(i)[0],
          top: '48%',
          textAlign: 'center',
          itemGap: 2,
          textStyle: { color: theme.fg, fontSize: phone ? 15 : 18, fontWeight: 700 },
          subtextStyle: { color: theme.muted, fontSize: 11, width: 84, overflow: 'truncate' },
        },
      ];
    };
    return {
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { name: string; value: number; percent: number }) =>
          `${p.name}<br/>${currencySymbol(m.currency)}${money(p.value, locale)} · ${pct(p.percent / 100, locale)}`,
      },
      title: [
        heading(t('dash.pnl.themeWeight.byType'), 0),
        heading(t('dash.pnl.themeWeight.bySector'), 1),
        ...centerStat(typeData, 0),
        ...centerStat(sectorData, 1),
      ],
      series: [pie(typeData, at(0)), pie(sectorData, at(1))],
    };
  }, [typeData, sectorData, theme, locale, phone, t, m.currency]);
  const share = (v: number) => pct(total > 0 ? v / total : null, locale);
  return (
    <ChartCard
      id="theme-weight"
      title={t('dash.pnl.themeWeight.title')}
      info={t('dash.pnl.themeWeight.info')}
      empty={rows.length === 0 ? t('dash.empty.noHoldings') : null}
      extra={<PriceBadge prices={m.pnl.prices} locale={locale} />}
      table={() => ({
        columns: [t('dash.pnl.themeWeight.group'), t('dash.col.name'), t('dash.pnl.value'), t('dash.col.weight')],
        rows: [
          ...types.map((r) => [
            t('dash.pnl.themeWeight.byType'),
            typeName(r.name),
            money(r.value, locale),
            share(r.value),
          ]),
          ...rows.map((r) => [
            t('dash.pnl.themeWeight.bySector'),
            name(r.name),
            money(r.value, locale),
            share(r.value),
          ]),
        ],
      })}
    >
      {(ref) => (
        <div className="flex flex-1 flex-col justify-between">
          <EChart
            ref={ref}
            option={option}
            height={phone ? 175 : 190}
            label={t('dash.pnl.themeWeight.title')}
            theme={theme}
            testId="chart-theme-weight"
          />
          <DualDonutLegend left={typeData} right={sectorData} otherLabel={t('dash.other')} />
        </div>
      )}
    </ChartCard>
  );
}

/** Each held ticker's price vs its average cost (trade currency), best first, with Top-N cap for 100+ stock portfolios. */
export function HeldReturnWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const logoVer = useLogoVersion();
  const [limit, setLimit] = useState<'12' | '24' | 'all'>('12');
  const allRows = useMemo(
    () =>
      m.pnl.held
        .filter((h) => h.returnPct !== null)
        .slice()
        .reverse(),
    [m.pnl.held],
  );
  const rows = useMemo(() => {
    if (limit === 'all') return allRows;
    const n = Number(limit);
    if (allRows.length <= n) return allRows;
    const half = Math.floor(n / 2);
    return [...allRows.slice(0, half), ...allRows.slice(-half)];
  }, [allRows, limit]);
  const option = useMemo(
    () => ({
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { dataIndex: number }) => {
          const r = rows[p.dataIndex]!;
          return `${tickerTooltipTitle(r.symbol)}<br/>${pct(r.returnPct, locale)} · ${currencySymbol(m.currency)}${money(r.value, locale)}`;
        },
      },
      grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => pct(v, locale, 0)),
      },
      yAxis: {
        type: 'category',
        data: rows.map((r) => r.symbol),
        ...axisStyle(theme),
        axisLabel: tickerYAxisLabel(
          rows.map((r) => r.symbol),
          theme.fg,
        ),
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          data: rows.map((r) => ({
            value: r.returnPct!,
            itemStyle: {
              color: signColor(theme, r.returnPct!),
              borderRadius: r.returnPct! >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4],
            },
          })),
        },
      ],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, theme, locale, m.currency, logoVer],
  );
  return (
    <ChartCard
      id="held-return"
      title={t('dash.pnl.held.title')}
      info={t('dash.pnl.held.info')}
      empty={allRows.length === 0 ? t('dash.empty.noHoldings') : null}
      extra={
        <div className="flex flex-wrap items-center gap-2">
          {allRows.length > 12 && (
            <SegmentedControl
              size="sm"
              value={limit}
              onChange={setLimit}
              options={[
                { value: '12', label: 'Top 12' },
                { value: '24', label: 'Top 24' },
                { value: 'all', label: `${locale === 'th' ? 'ทั้งหมด' : 'All'} (${allRows.length})` },
              ]}
            />
          )}
          <PriceBadge prices={m.pnl.prices} locale={locale} />
        </div>
      }
      table={() => ({
        columns: [
          t('dash.col.symbol'),
          t('dash.pnl.value'),
          t('dash.pnl.cost'),
          t('dash.pnl.return'),
          t('dash.pnl.source'),
        ],
        rows: m.pnl.held.map((r) => [
          formatOptionLabel(r.symbol),
          money(r.value, locale),
          money(r.cost, locale),
          pct(r.returnPct, locale),
          `${t(`dash.pnl.sources.${r.priceSource}`)} ${r.priceAsOf}`.trim(),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={Math.max(chartHeight(phone, 260), rows.length * 26 + 24)}
          fill
          label={t('dash.pnl.held.title')}
          theme={theme}
          onClick={(p) => {
            if (p.name) openTickerDrawer(p.name);
          }}
          testId="chart-held-return"
        />
      )}
    </ChartCard>
  );
}

/** Realized gain per month (sales vs their FIFO cost). */
export function MonthlyRealizedWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const r = m.pnl.monthlyRealized;
  const sym = currencySymbol(m.currency);
  const option = useMemo(
    () => ({
      tooltip: {
        ...shadowTooltip(theme),
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]!.dataIndex;
          return `${monthLabel(r.months[i]!, locale)}<br/>${sym}${money(r.gain[i]!, locale)} · ${t('dash.pnl.sellCount', { n: r.count[i] })}`;
        },
      },
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: r.months.map((x) => monthLabel(x, locale)), ...axisStyle(theme) },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)),
      },
      series: [{ type: 'bar', data: r.gain.map((v) => ({ value: v, itemStyle: { color: signColor(theme, v) } })) }],
    }),
    [r, theme, locale, sym, t],
  );
  return (
    <ChartCard
      id="monthly-realized"
      title={t('dash.pnl.monthly.title', { ccy: m.currency })}
      info={t('dash.pnl.monthly.info')}
      empty={m.pnl.sells.length === 0 ? t('dash.empty.noSells') : null}
      table={() => ({
        columns: [t('dash.col.month'), t('dash.pnl.realized'), t('dash.pnl.sells')],
        rows: r.months.map((x, i) => [monthLabel(x, locale), money(r.gain[i]!, locale), r.count[i]!]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 260)}
          fill
          label={t('dash.pnl.monthly.title', { ccy: m.currency })}
          theme={theme}
          testId="chart-monthly-realized"
        />
      )}
    </ChartCard>
  );
}

/** Every sale: days held (x, log) vs return (y), dot size by cost. */
export function SellScatterWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const sells = m.pnl.sells;
  const sym = currencySymbol(m.currency);
  const maxCost = Math.max(1, ...sells.map((s) => Math.abs(s.cost)));
  const option = useMemo(
    () => ({
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { dataIndex: number }) => {
          const s = sells.filter((x) => x.returnPct !== null)[p.dataIndex]!;
          return `${tickerTooltipTitle(s.symbol)} · ${s.date}<br/>${t('dash.pnl.days', { n: s.days })} · ${pct(s.returnPct, locale)}<br/>${sym}${money(s.gain, locale)}`;
        },
      },
      grid: { left: 8, right: 16, top: 16, bottom: 24, containLabel: true },
      xAxis: {
        type: 'log',
        min: 1,
        name: t('dash.pnl.daysAxis'),
        nameLocation: 'middle',
        nameGap: 24,
        nameTextStyle: { color: theme.muted },
        ...axisStyle(theme),
      },
      yAxis: {
        type: 'value',
        min: Y_MIN,
        max: Y_MAX,
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => pct(v, locale, 0)),
      },
      series: [
        {
          type: 'scatter',
          data: sells
            .filter((s) => s.returnPct !== null)
            .map((s) => ({
              value: [Math.max(1, s.days), Math.min(Y_MAX, Math.max(Y_MIN, s.returnPct!))],
              symbolSize: 5 + 20 * Math.sqrt(Math.abs(s.cost) / maxCost),
              itemStyle: { color: colorOf(m.colors, theme, s.symbol), opacity: 0.75 },
            })),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: theme.muted },
            data: [{ yAxis: 0 }],
            label: { show: false },
          },
        },
      ],
    }),
    [sells, theme, locale, sym, t, maxCost, m.colors],
  );
  return (
    <ChartCard
      id="sell-scatter"
      title={t('dash.pnl.scatter.title')}
      info={t('dash.pnl.scatter.info')}
      empty={sells.length === 0 ? t('dash.empty.noSells') : null}
      table={() => ({
        columns: [
          t('dash.col.date'),
          t('dash.col.symbol'),
          t('dash.pnl.daysAxis'),
          t('dash.pnl.cost'),
          t('dash.pnl.realized'),
          t('dash.pnl.return'),
        ],
        rows: sells.map((s) => [
          s.date,
          s.symbol,
          s.days,
          money(s.cost, locale),
          money(s.gain, locale),
          pct(s.returnPct, locale),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 340)}
          label={t('dash.pnl.scatter.title')}
          theme={theme}
          testId="chart-sell-scatter"
        />
      )}
    </ChartCard>
  );
}

/** Realized gain by how long the lots were held before the sale, with count and win rate. */
export function HoldPeriodWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const b = m.pnl.holdBuckets;
  const sym = currencySymbol(m.currency);
  const option = useMemo(
    () => ({
      tooltip: {
        ...shadowTooltip(theme),
        formatter: (ps: { dataIndex: number }[]) => {
          const x = b[ps[0]!.dataIndex]!;
          return `${t(`dash.pnl.buckets.${x.key}`)}<br/>${sym}${money(x.gain, locale)}<br/>${t('dash.pnl.winRate', { n: x.count, rate: pct(x.count ? x.wins / x.count : null, locale, 0) })}`;
        },
      },
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: b.map((x) => t(`dash.pnl.buckets.${x.key}`)), ...axisStyle(theme) },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)),
      },
      series: [
        {
          type: 'bar',
          data: b.map((x) => ({ value: x.gain, itemStyle: { color: signColor(theme, x.gain) } })),
          label: {
            show: true,
            position: 'top',
            color: theme.muted,
            fontSize: 11,
            formatter: (p: { dataIndex: number }) => {
              const x = b[p.dataIndex]!;
              return x.count ? `${x.count} · ${pct(x.wins / x.count, locale, 0)}` : '';
            },
          },
        },
      ],
    }),
    [b, theme, locale, sym, t],
  );
  return (
    <ChartCard
      id="hold-period"
      title={t('dash.pnl.hold.title')}
      info={t('dash.pnl.hold.info')}
      empty={m.pnl.sells.length === 0 ? t('dash.empty.noSells') : null}
      table={() => ({
        columns: [t('dash.pnl.period'), t('dash.pnl.sells'), t('dash.pnl.wins'), t('dash.pnl.realized')],
        rows: b.map((x) => [t(`dash.pnl.buckets.${x.key}`), x.count, x.wins, money(x.gain, locale)]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 220)}
          fill
          label={t('dash.pnl.hold.title')}
          theme={theme}
          testId="chart-hold-period"
        />
      )}
    </ChartCard>
  );
}

/** Buys and sales per month (counts). */
export function ActivityWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const a = m.pnl.activity;
  const option = useMemo(
    () => ({
      tooltip: shadowTooltip(theme),
      legend: { top: 0, textStyle: { color: theme.fg } },
      grid: { left: 8, right: 8, top: 28, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: a.months.map((x) => monthLabel(x, locale)), ...axisStyle(theme) },
      yAxis: { type: 'value', minInterval: 1, ...axisStyle(theme) },
      series: [
        { name: t('dash.pnl.buys'), type: 'bar', stack: 'n', data: a.buys, itemStyle: { color: theme.primary } },
        { name: t('dash.pnl.sells'), type: 'bar', stack: 'n', data: a.sells, itemStyle: { color: theme.accent } },
      ],
    }),
    [a, theme, locale, t],
  );
  return (
    <ChartCard
      id="activity"
      title={t('dash.pnl.activity.title')}
      info={t('dash.pnl.activity.info')}
      empty={m.tradeCount === 0 ? t('dash.empty.noTrades') : null}
      table={() => ({
        columns: [t('dash.col.month'), t('dash.pnl.buys'), t('dash.pnl.sells')],
        rows: a.months.map((x, i) => [monthLabel(x, locale), a.buys[i]!, a.sells[i]!]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 260)}
          fill
          label={t('dash.pnl.activity.title')}
          theme={theme}
          testId="chart-activity"
        />
      )}
    </ChartCard>
  );
}
