import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChartCard } from '../ChartCard';
import { EChart } from '../charts/EChart';
import {
  axisLabelFmt,
  axisStyle,
  chartHeight,
  compact,
  currencySymbol,
  dayLabel,
  money,
  monthLabel,
  pct,
  shadowTooltip,
  tooltipStyle,
} from '../fmt';
import type { WidgetProps } from './types';
import { Badge } from '@/components/ui/badge';

/**
 * The portfolio read as personal financial statements (model `bridge`, `dividends`, `balance`, `identity`,
 * `turnover`; see wealthModel.ts).
 */

const ratio = (v: number | null, locale: WidgetProps['locale']) =>
  v === null ? '–' : v.toLocaleString(locale, { maximumFractionDigits: 2 });

/** #2 Dividends per month: net and withholding stacked, the cumulative net as a line. */
export function DividendWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const sym = currencySymbol(m.currency);
  const d = m.dividends;
  const option = useMemo(
    () => ({
      tooltip: {
        ...shadowTooltip(theme),
        formatter: (ps: { dataIndex: number; axisValueLabel: string }[]) => {
          const i = ps[0]?.dataIndex ?? 0;
          const row = (k: string, v: number) => `${t(k)}: ${sym}${money(v, locale)}`;
          return [
            ps[0]?.axisValueLabel ?? '',
            row('dash.div.gross', d.gross[i] ?? 0),
            row('dash.div.wht', d.wht[i] ?? 0),
            row('dash.div.net', d.net[i] ?? 0),
            row('dash.div.cumulative', d.cumulative[i] ?? 0),
          ].join('<br/>');
        },
      },
      legend: { top: 0, textStyle: { color: theme.fg } },
      grid: { left: 8, right: 8, top: 32, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: d.months.map((x) => monthLabel(x, locale)), ...axisStyle(theme) },
      yAxis: [
        { type: 'value', ...axisStyle(theme), axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)) },
        {
          type: 'value',
          ...axisStyle(theme),
          splitLine: { show: false },
          axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)),
        },
      ],
      series: [
        // Gross is drawn as an outlined frame; net fills it from the bottom, so the faint hatched gap left at the top
        // is the tax withheld: "got this much, out of this much".
        {
          name: t('dash.div.gross'),
          type: 'bar',
          data: d.gross,
          barMaxWidth: 28,
          itemStyle: {
            color: theme.card,
            borderColor: theme.negative,
            borderWidth: 1,
            decal: { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [1, 5], color: theme.negative },
          },
          z: 1,
        },
        {
          name: t('dash.div.net'),
          type: 'bar',
          data: d.net,
          barGap: '-100%',
          barMaxWidth: 28,
          itemStyle: { color: theme.positive },
          z: 2,
        },
        {
          name: t('dash.div.cumulative'),
          type: 'line',
          yAxisIndex: 1,
          data: d.cumulative,
          showSymbol: false,
          lineStyle: { width: 2, color: theme.primary },
          itemStyle: { color: theme.primary },
        },
      ],
    }),
    [d, theme, locale, sym, t],
  );
  const summary = t('dash.div.summary', {
    gross: `${sym}${money(d.total.gross, locale)}`,
    net: `${sym}${money(d.total.net, locale)}`,
    ttm: pct(d.ttmYield, locale, 2),
  });
  return (
    <ChartCard
      id="dividends"
      title={t('dash.div.title')}
      info={`${t('dash.div.info')}${d.estimated ? ` ${t('dash.div.estimated')}` : ''}`}
      empty={d.months.length === 0 ? t('dash.empty.noDividends') : null}
      extra={
        d.months.length ? (
          <span className="text-xs text-muted-foreground" data-testid="div-summary">
            {summary}
          </span>
        ) : null
      }
      table={() => ({
        columns: [t('dash.col.month'), t('dash.div.gross'), t('dash.div.wht'), t('dash.div.net')],
        rows: [
          ...d.months.map((x, i) => [
            monthLabel(x, locale),
            money(d.gross[i]!, locale),
            money(d.wht[i]!, locale),
            money(d.net[i]!, locale),
          ]),
          ...d.bySymbol.map((s) => [
            `${s.symbol} (${t('dash.div.yoc')} ${pct(s.yieldOnCost, locale, 2)})`,
            money(s.gross, locale),
            '',
            '',
          ]),
        ],
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 300)}
          fill
          label={t('dash.div.title')}
          theme={theme}
          testId="chart-dividends"
        />
      )}
    </ChartCard>
  );
}

/**
 * #3 Month-end balance sheet from the statements: holdings and cash stacked, net capital put in as a line. With
 * prices fetched on the Experimental page newer than the last statement, one more point at that close ends it (shaded
 * and badged "from API").
 */
export function BalanceWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const th = locale === 'th';
  const sym = currencySymbol(m.currency);
  const b = m.balance;
  const live = b.live;
  const [benchMode, setBenchMode] = useState<'off' | 'sp500' | 'qqq' | 'gold' | 'custom'>('off');
  const [customBenchPct, setCustomBenchPct] = useState<number>(10);

  const benchRate =
    benchMode === 'sp500' ? 10 : benchMode === 'qqq' ? 14 : benchMode === 'gold' ? 8 : benchMode === 'custom' ? customBenchPct : null;

  const benchLabel =
    benchMode === 'sp500'
      ? 'S&P 500 (~10%/yr)'
      : benchMode === 'qqq'
        ? 'QQQ (~14%/yr)'
        : benchMode === 'gold'
          ? th
            ? 'ทองคำ (~8%/ปี)'
            : 'Gold (~8%/yr)'
          : `${th ? 'เป้า' : 'Target'} (${customBenchPct}%/${th ? 'ปี' : 'yr'})`;

  const labels = useMemo(
    () => [...b.dates.map((x) => monthLabel(x.slice(0, 7), locale)), ...(live ? [dayLabel(live.date, locale)] : [])],
    [b.dates, live, locale],
  );

  // Hypothetical compound value if the same net capital inflows were invested at `benchRate`%/yr
  const benchSeries = useMemo<(number | null)[] | null>(() => {
    if (benchRate === null || b.dates.length === 0) return null;
    const allDates = [...b.dates, ...(live ? [live.date] : [])];
    const allCap = [...b.capital, ...(live ? [live.capital ?? null] : [])];
    const out: (number | null)[] = [];
    let bal = 0;
    let prevCap: number | null = null;
    let prevMs: number | null = null;
    for (let i = 0; i < allDates.length; i++) {
      const cap = allCap[i] ?? null;
      const ms = Date.parse(`${allDates[i]}T00:00:00Z`);
      if (cap === null) {
        out.push(null);
        continue;
      }
      if (prevCap === null || prevMs === null) {
        bal = Math.max(0, cap);
      } else {
        const dtYears = Math.max(0, (ms - prevMs) / (365.25 * 86_400_000));
        const flow = cap - prevCap;
        bal = Math.max(0, bal * Math.pow(1 + benchRate / 100, dtYears) + flow);
      }
      prevCap = cap;
      prevMs = ms;
      out.push(Math.round(bal));
    }
    return out;
  }, [benchRate, b.dates, b.capital, live]);

  const option = useMemo(() => {
    const withLive = <T,>(xs: T[], v: T) => (live ? [...xs, v] : xs);
    return {
      tooltip: {
        ...tooltipStyle(theme),
        trigger: 'axis',
        valueFormatter: (v: number | null) => (v === null ? '–' : `${sym}${money(v, locale)}`),
      },
      legend: { top: 0, textStyle: { color: theme.fg } },
      grid: { left: 8, right: 8, top: 32, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: labels, boundaryGap: false, ...axisStyle(theme) },
      yAxis: { type: 'value', ...axisStyle(theme), axisLabel: axisLabelFmt(theme, (v: number) => compact(v, locale)) },
      series: [
        // Cash at the bottom so its band reads from zero; stocks stacked on it. No edge lines on the bands, so the only
        // line at the top is the total, not a cash line drawn at stocks + cash.
        {
          name: t('dash.balance.cash'),
          type: 'line',
          stack: 'bs',
          areaStyle: { opacity: 0.6, color: theme.accent },
          data: withLive(b.cash, live?.cash ?? 0),
          showSymbol: false,
          itemStyle: { color: theme.accent },
          lineStyle: { width: 0 },
        },
        {
          name: t('dash.balance.holdings'),
          type: 'line',
          stack: 'bs',
          areaStyle: { opacity: 0.45, color: theme.primary },
          data: withLive(b.holdings, live?.holdings ?? 0),
          showSymbol: false,
          itemStyle: { color: theme.primary },
          lineStyle: { width: 0 },
          ...(live && labels.length > 1
            ? {
                markArea: {
                  silent: true,
                  itemStyle: { color: theme.muted, opacity: 0.12 },
                  label: { show: true, position: 'insideTop', color: theme.muted, formatter: 'API' },
                  data: [[{ xAxis: labels.length - 2 }, { xAxis: labels.length - 1 }]],
                },
              }
            : {}),
        },
        {
          name: t('dash.balance.total'),
          type: 'line',
          data: withLive(
            b.holdings.map((h, i) => h + b.cash[i]!),
            live ? live.holdings + live.cash : 0,
          ),
          showSymbol: false,
          itemStyle: { color: theme.primary },
          lineStyle: { color: theme.primary, width: 2 },
        },
        {
          name: t('dash.balance.capital'),
          type: 'line',
          data: withLive(b.capital, live?.capital ?? null),
          showSymbol: false,
          itemStyle: { color: theme.fg },
          lineStyle: { color: theme.fg, type: 'dashed', width: 2 },
        },
        ...(benchSeries
          ? [
              {
                name: benchLabel,
                type: 'line',
                data: benchSeries,
                showSymbol: false,
                itemStyle: { color: theme.info },
                lineStyle: { color: theme.info, type: 'dotted', width: 2.2 },
              },
            ]
          : []),
      ],
    };
  }, [b, live, labels, benchSeries, benchLabel, theme, locale, sym, t]);
  return (
    <ChartCard
      id="balance"
      title={t('dash.balance.title')}
      info={t('dash.balance.info')}
      extra={
        <div className="flex flex-wrap items-center gap-1.5">
          {b.dates.length > 0 && (
            <div className="inline-flex items-center gap-1 rounded-full border border-border/75 bg-background/70 px-2 py-0.5 text-[11px]">
              <span className="text-muted-foreground">{th ? 'เทียบ:' : 'vs:'}</span>
              <select
                aria-label="Benchmark overlay"
                value={benchMode}
                onChange={(e) => setBenchMode(e.target.value as typeof benchMode)}
                className="bg-transparent font-semibold text-foreground outline-none"
              >
                <option value="off">{th ? 'ปิด' : 'Off'}</option>
                <option value="sp500">S&amp;P 500 (10%)</option>
                <option value="qqq">QQQ (14%)</option>
                <option value="gold">{th ? 'ทองคำ (8%)' : 'Gold (8%)'}</option>
                <option value="custom">{th ? 'พิมพ์ % เอง' : 'Custom %'}</option>
              </select>
              {benchMode === 'custom' && (
                <span className="inline-flex items-center gap-0.5 border-l border-border/60 pl-1">
                  <input
                    type="number"
                    step="0.5"
                    value={customBenchPct}
                    onChange={(e) => setCustomBenchPct(Number(e.target.value) || 0)}
                    className="num w-10 bg-transparent text-right font-bold outline-none"
                    data-unmasked
                  />
                  <span>%</span>
                </span>
              )}
            </div>
          )}
          {live && (
            <Badge tone="info" data-testid="balance-live">
              {t(m.pnl.prices.simulated ? 'dash.balance.liveSample' : 'dash.balance.live', { date: dayLabel(live.date, locale) })}
            </Badge>
          )}
        </div>
      }
      empty={b.dates.length === 0 ? t('dash.empty.noStatements') : null}
      table={() => ({
        columns: [t('dash.col.date'), t('dash.balance.holdings'), t('dash.balance.cash'), t('dash.balance.capital')],
        rows: [
          ...b.dates.map((x, i) => [
            x,
            money(b.holdings[i]!, locale),
            money(b.cash[i]!, locale),
            b.capital[i] === null ? '–' : money(b.capital[i]!, locale),
          ]),
          ...(live
            ? [
                [
                  `${live.date} (API)`,
                  money(live.holdings, locale),
                  money(live.cash, locale),
                  live.capital === null ? '–' : money(live.capital, locale),
                ],
              ]
            : []),
        ],
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 300)}
          fill
          label={t('dash.balance.title')}
          theme={theme}
          testId="chart-balance"
        />
      )}
    </ChartCard>
  );
}

/** #8 The trader: win rate and payoff, and how long winners vs losers were held (box plot). */
export function IdentityWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const sym = currencySymbol(m.currency);
  const id = m.identity;
  const option = useMemo(() => {
    const labels = [
      t('dash.identity.winners', { n: id.hold.winnerCount }),
      t('dash.identity.losers', { n: id.hold.loserCount }),
    ];
    return {
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { name: string; value: number[] }) => {
          const v = p.value.slice(-5);
          return `${p.name}<br/>${t('dash.identity.box', { min: v[0], q1: v[1], med: v[2], q3: v[3], max: v[4] })}`;
        },
      },
      grid: { left: 8, right: 16, top: 8, bottom: 28, containLabel: true },
      yAxis: { type: 'category', data: labels, ...axisStyle(theme) },
      xAxis: {
        type: 'value',
        name: t('dash.identity.days'),
        nameLocation: 'middle',
        nameGap: 24,
        ...axisStyle(theme),
      },
      series: [
        {
          type: 'boxplot',
          data: [
            { value: id.hold.winners ?? [], itemStyle: { color: theme.card, borderColor: theme.positive } },
            { value: id.hold.losers ?? [], itemStyle: { color: theme.card, borderColor: theme.negative } },
          ],
        },
      ],
    };
  }, [id, theme, t]);
  const stats: [string, string][] = [
    [t('dash.identity.winRate'), pct(id.winRate, locale)],
    [t('dash.identity.avgWin'), id.avgWin === null ? '–' : `${sym}${money(id.avgWin, locale)}`],
    [t('dash.identity.avgLoss'), id.avgLoss === null ? '–' : `${sym}${money(id.avgLoss, locale)}`],
    [t('dash.identity.payoff'), ratio(id.payoff, locale)],
    [t('dash.identity.profitFactor'), ratio(id.profitFactor, locale)],
  ];
  return (
    <ChartCard
      id="identity"
      title={t('dash.identity.title')}
      info={t('dash.identity.info')}
      empty={id.sells === 0 ? t('dash.empty.noSells') : null}
      table={() => ({ columns: [t('dash.col.name'), ''], rows: stats })}
    >
      {(ref) => (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5" data-testid="identity-stats">
            {stats.map(([k, v]) => (
              <div key={k} className="rounded-md border p-2">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <EChart
            ref={ref}
            option={option}
            height={chartHeight(phone, 200)}
            label={t('dash.identity.title')}
            theme={theme}
            testId="chart-identity"
          />
        </div>
      )}
    </ChartCard>
  );
}

/** #8 Turnover per year: sales ÷ average capital in stocks (1× = the whole portfolio sold once). */
export function TurnoverWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const sym = currencySymbol(m.currency);
  const tv = m.turnover;
  const option = useMemo(
    () => ({
      tooltip: {
        ...shadowTooltip(theme),
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex ?? 0;
          return [
            tv.years[i],
            `${t('dash.turnover.ratio')}: ${tv.ratio[i] === null ? '–' : `${ratio(tv.ratio[i]!, locale)}×`}`,
            `${t('dash.turnover.sold')}: ${sym}${money(tv.sold[i]!, locale)}`,
            `${t('dash.turnover.capital')}: ${sym}${money(tv.capital[i]!, locale)}`,
          ].join('<br/>');
        },
      },
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: tv.years.map(String), ...axisStyle(theme) },
      yAxis: { type: 'value', ...axisStyle(theme), axisLabel: axisLabelFmt(theme, (v: number) => `${v}×`) },
      series: [
        {
          type: 'bar',
          data: tv.ratio,
          barMaxWidth: 40,
          itemStyle: { color: theme.primary },
          label: {
            show: true,
            position: 'top',
            color: theme.fg,
            fontSize: 10,
            formatter: (p: { value: unknown }) => (typeof p.value !== 'number' ? '' : `${ratio(p.value, locale)}×`),
          },
        },
      ],
    }),
    [tv, theme, locale, sym, t],
  );
  return (
    <ChartCard
      id="turnover"
      title={t('dash.turnover.title')}
      info={t('dash.turnover.info')}
      empty={tv.years.length === 0 ? t('dash.empty.noTrades') : null}
      table={() => ({
        columns: [
          t('dash.turnover.year'),
          t('dash.turnover.sold'),
          t('dash.turnover.capital'),
          t('dash.turnover.ratio'),
        ],
        rows: tv.years.map((y, i) => [
          y,
          money(tv.sold[i]!, locale),
          money(tv.capital[i]!, locale),
          tv.ratio[i] === null ? '–' : ratio(tv.ratio[i]!, locale),
        ]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 240)}
          label={t('dash.turnover.title')}
          theme={theme}
          testId="chart-turnover"
        />
      )}
    </ChartCard>
  );
}
