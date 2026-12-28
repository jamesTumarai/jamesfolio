import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ChartCard } from '@/features/dashboard/ChartCard';
import { EChart } from '@/features/dashboard/charts/EChart';
import type { ChartTheme } from '@/features/dashboard/charts/theme';
import { axisLabelFmt, axisStyle, chartHeight, compact, money, pct, tooltipStyle } from '@/features/dashboard/fmt';
import { colorOf } from '@/features/dashboard/widgets/types';
import { PERF_OTHER, type PerfResult } from '@/domain/performance';
import { tickerLegend, tickerTooltipRow, useLogoVersion } from '@/lib/tickerLogos';
import { useSplitMarkLine } from './useSplitMarkLine';

export interface ChartProps {
  r: PerfResult;
  theme: ChartTheme;
  locale: 'th' | 'en';
  phone: boolean;
  colors: Record<string, string>;
}

export const BENCH_COLOR = (theme: ChartTheme): Record<string, string> => ({
  QQQ: theme.palette[0]!,
  SPY: theme.palette[1]!,
  GLD: theme.palette[6] ?? '#F0E442',
});

export const lineSeries = (name: string, data: (number | null)[], weeks: string[], color: string, extra = {}) => ({
  name,
  type: 'line',
  symbol: 'none',
  connectNulls: false,
  data: weeks.map((w, i) => [w, data[i]]),
  lineStyle: { color, width: 2 },
  itemStyle: { color },
  ...extra,
});

/** Time x-axis; labels that would collide are dropped, and a phone gets fewer of them. */
export const timeAxis = (theme: ChartTheme, phone = false) => {
  const style = axisStyle(theme);
  return {
    type: 'time',
    ...style,
    ...(phone ? { splitNumber: 3 } : {}),
    axisLabel: { ...style.axisLabel, hideOverlap: true },
    splitLine: { show: false },
  };
};

/** TWR of the portfolio vs the price return (in THB) of QQQ, SPY and gold. */
export function TwrChart({ r, theme, locale, phone }: ChartProps) {
  const { t } = useTranslation();
  const logoVer = useLogoVersion();
  const bench = useMemo(() => BENCH_COLOR(theme), [theme]);
  const option = useMemo(() => {
    const alias: Record<string, string> = {};
    for (const b of r.benchmarks) alias[t(`exp.bench.${b.symbol}`)] = b.symbol;
    return {
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'axis',
        formatter: (params: unknown) => {
          const list = Array.isArray(params)
            ? (params as { axisValueLabel?: string; marker?: string; seriesName?: string; value?: [string, number | null] }[])
            : [];
          if (!list.length) return '';
          const head = `<div style="font-weight:700;margin-bottom:4px">${list[0]?.value?.[0] ?? list[0]?.axisValueLabel ?? ''}</div>`;
          const rows = list
            .filter((p) => p.value?.[1] !== null && p.value?.[1] !== undefined)
            .map((p) => {
              const nm = p.seriesName ?? '';
              return tickerTooltipRow(p.marker ?? '', nm, pct(p.value?.[1] ?? null, locale), Boolean(alias[nm]), alias[nm]);
            });
          return head + rows.join('');
        },
      },
      legend: tickerLegend([], theme.fg, alias),
      grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
      xAxis: timeAxis(theme),
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => pct(v, locale, 0)),
      },
      series: [
        lineSeries(t('exp.portfolio'), r.twr, r.weeks, theme.primary, {
          lineStyle: { color: theme.primary, width: 3 },
        }),
        ...r.benchmarks.map((b) => lineSeries(t(`exp.bench.${b.symbol}`), b.twr, r.weeks, bench[b.symbol]!)),
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, theme, locale, t, bench, logoVer]);
  return (
    <ChartCard
      id="exp-twr"
      title={t('exp.twr.title')}
      info={t('exp.twr.info')}
      table={() => ({
        columns: [t('dash.col.date'), t('exp.portfolio'), ...r.benchmarks.map((b) => t(`exp.bench.${b.symbol}`))],
        rows: r.weeks.map((w, i) => [
          w,
          pct(r.twr[i]!, locale),
          ...r.benchmarks.map((b) => pct(b.twr[i] ?? null, locale)),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 320)}
          fill
          label={t('exp.twr.title')}
          theme={theme}
          testId="chart-exp-twr"
        />
      )}
    </ChartCard>
  );
}

/** Money put in vs portfolio value vs the same flows put into each benchmark (shadow portfolios). */
export function EquityChart({ r, theme, locale, phone }: ChartProps) {
  const { t } = useTranslation();
  const logoVer = useLogoVersion();
  const bench = useMemo(() => BENCH_COLOR(theme), [theme]);
  const option = useMemo(() => {
    const alias: Record<string, string> = {};
    for (const b of r.benchmarks) alias[t(`exp.bench.${b.symbol}`)] = b.symbol;
    return {
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'axis',
        formatter: (params: unknown) => {
          const list = Array.isArray(params)
            ? (params as { axisValueLabel?: string; marker?: string; seriesName?: string; value?: [string, number | null] }[])
            : [];
          if (!list.length) return '';
          const head = `<div style="font-weight:700;margin-bottom:4px">${list[0]?.value?.[0] ?? list[0]?.axisValueLabel ?? ''}</div>`;
          const rows = list
            .filter((p) => p.value?.[1] !== null && p.value?.[1] !== undefined)
            .map((p) => {
              const nm = p.seriesName ?? '';
              const v = p.value?.[1];
              return tickerTooltipRow(
                p.marker ?? '',
                nm,
                v === null || v === undefined ? '–' : `฿${money(v, locale, 0)}`,
                Boolean(alias[nm]),
                alias[nm],
              );
            });
          return head + rows.join('');
        },
      },
      legend: tickerLegend([], theme.fg, alias),
      // Five series: on a phone the legend takes two rows, and the second sat on the top axis label.
      grid: { left: 8, right: 16, top: phone ? 56 : 36, bottom: 8, containLabel: true },
      xAxis: timeAxis(theme),
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)),
      },
      series: [
        lineSeries(t('exp.portfolio'), r.value, r.weeks, theme.primary, {
          lineStyle: { color: theme.primary, width: 3 },
          areaStyle: { color: theme.primary, opacity: 0.08 },
        }),
        ...r.benchmarks.map((b) => lineSeries(t(`exp.bench.${b.symbol}`), b.shadow, r.weeks, bench[b.symbol]!)),
        lineSeries(t('exp.invested'), r.invested, r.weeks, theme.muted, {
          step: 'end',
          lineStyle: { color: theme.muted, width: 2, type: 'dashed' },
        }),
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, theme, locale, t, bench, phone, logoVer]);
  return (
    <ChartCard
      id="exp-equity"
      title={t('exp.equity.title')}
      info={t('exp.equity.info')}
      table={() => ({
        columns: [
          t('dash.col.date'),
          t('exp.portfolio'),
          ...r.benchmarks.map((b) => t(`exp.bench.${b.symbol}`)),
          t('exp.invested'),
        ],
        rows: r.weeks.map((w, i) => [
          w,
          money(r.value[i]!, locale),
          ...r.benchmarks.map((b) => (b.shadow[i] === null ? '–' : money(b.shadow[i]!, locale))),
          money(r.invested[i]!, locale),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 320)}
          fill
          label={t('exp.equity.title')}
          theme={theme}
          testId="chart-exp-equity"
        />
      )}
    </ChartCard>
  );
}

/** Value of each ticker held today, week by week, stacked (THB, or each week's share of the total). */
export function StackChart({ r, theme, locale, phone, colors }: ChartProps) {
  const { t } = useTranslation();
  const logoVer = useLogoVersion();
  const [share, setShare] = useState(false);
  const name = useCallback((s: string) => (s === PERF_OTHER ? t('exp.stack.other') : s), [t]);
  const symbols = useMemo(() => r.stack.map((s) => s.symbol), [r.stack]);
  const tickerSymbols = useMemo(() => symbols.filter((s) => s !== PERF_OTHER), [symbols]);
  const splitLine = useSplitMarkLine(symbols, r.weeks, theme);
  const option = useMemo(() => {
    const tickerSet = new Set(tickerSymbols);
    const data = (values: number[]) =>
      r.weeks.map((w, i) => [w, share ? (r.value[i]! > 0 ? values[i]! / r.value[i]! : 0) : values[i]!]);
    return {
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'axis',
        formatter: (ps: { seriesName: string; dataIndex: number; marker: string }[]) => {
          const i = ps[0]!.dataIndex;
          const total = r.value[i]!;
          const head = `<div style="font-weight:700;margin-bottom:4px">${r.weeks[i]} · ${t('exp.stack.total')} ฿${money(total, locale, 0)}</div>`;
          const lines = ps
            .map((p) => ({ p, v: r.stack.find((s) => name(s.symbol) === p.seriesName)!.values[i]! }))
            .filter((x) => x.v > 0)
            .sort((a, b) => b.v - a.v)
            .map(({ p, v }) =>
              tickerTooltipRow(
                p.marker,
                p.seriesName,
                `฿${money(v, locale, 0)} · ${pct(total > 0 ? v / total : null, locale)}`,
                tickerSet.has(p.seriesName),
              ),
            );
          return head + lines.join('');
        },
      },
      legend: tickerLegend(tickerSymbols, theme.fg),
      grid: { left: 8, right: 16, top: 38, bottom: 8, containLabel: true },
      xAxis: timeAxis(theme),
      yAxis: {
        type: 'value',
        ...(share ? { max: 1 } : {}),
        ...axisStyle(theme),
        axisLabel: {
          ...axisStyle(theme).axisLabel,
          formatter: (v: number) => (share ? pct(v, locale, 0) : compact(v, locale)),
        },
      },
      series: r.stack.map((s, k) => {
        const color = s.symbol === PERF_OTHER ? theme.muted : colorOf(colors, theme, s.symbol);
        return {
          name: name(s.symbol),
          type: 'line',
          stack: 'value',
          symbol: 'none',
          lineStyle: { width: 0 },
          areaStyle: { color, opacity: 0.85 },
          itemStyle: { color },
          emphasis: { focus: 'series' },
          data: data(s.values),
          // Stock splits of the stacked tickers: the values use raw prices, so a split reads as a drop.
          ...(k === 0 && splitLine ? { markLine: splitLine } : {}),
        };
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, theme, locale, share, colors, name, t, splitLine, tickerSymbols, logoVer]);
  return (
    <ChartCard
      id="exp-stack"
      title={t('exp.stack.title')}
      info={t('exp.stack.info')}
      extra={
        <SegmentedControl
          size="sm"
          tone="primary"
          value={share ? 'share' : 'baht'}
          onChange={(v) => setShare(v === 'share')}
          ariaLabel={t('exp.stack.mode')}
          options={[
            { value: 'baht', label: t('exp.stack.baht') },
            { value: 'share', label: t('exp.stack.share') },
          ]}
        />
      }
      table={() => ({
        columns: [t('dash.col.date'), ...r.stack.map((s) => name(s.symbol)), t('exp.stack.total')],
        rows: r.weeks.map((w, i) => [
          w,
          ...r.stack.map((s) => money(s.values[i]!, locale)),
          money(r.value[i]!, locale),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 380)}
          label={t('exp.stack.title')}
          theme={theme}
          testId="chart-exp-stack"
        />
      )}
    </ChartCard>
  );
}
