import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { ChartCard } from '../ChartCard';
import { EChart } from '../charts/EChart';
import { DualDonutLegend } from '../charts/donut';
import { treemapCenterLayout } from '../charts/theme';
import { chartHeight, money, pct, tooltipStyle } from '../fmt';
import { maskCount } from '@/lib/maskState';
import { OTHER, SANKEY_HELD, SANKEY_IN, SANKEY_SOLD } from '../model';
import { formatOptionLabel } from '@/domain/options';
import { TickerLogo } from '@/components/TickerLogo';
import { getTickerLogoUri, tickerTooltipTitle, useLogoVersion } from '@/lib/tickerLogos';
import { colorOf, useSectorName, type WidgetProps } from './types';
import { sectorColor } from '@/features/colors/tickerColors';
import { openTickerDrawer } from '@/app/tickerDrawerStore';

/** #5 Concentration treemap by cost basis (THB), with HHI, Effective N and Top-1/3/5. */
export function TreemapWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const logoVer = useLogoVersion();
  const c = m.concentration;
  const TREEMAP_CAP = 24;
  const treemapData = useMemo(() => {
    const weights = c?.weights ?? [];
    const top = weights.slice(0, TREEMAP_CAP).map((w) => ({
      name: w.symbol,
      value: Number(w.costBasisTHB),
      weight: w.weight,
      itemStyle: { color: colorOf(m.colors, theme, w.symbol) },
    }));
    const rest = weights.slice(TREEMAP_CAP);
    if (rest.length > 0) {
      top.push({
        name: OTHER,
        value: rest.reduce((s, w) => s + Number(w.costBasisTHB), 0),
        weight: rest.reduce((s, w) => s + w.weight, 0),
        itemStyle: { color: theme.muted },
      });
    }
    return top;
  }, [c, m.colors, theme]);
  const option = useMemo(() => {
    const rich: Record<string, Record<string, unknown>> = {
      symLg: { fontSize: 32, fontWeight: 800, color: '#ffffff', lineHeight: 44, align: 'center' },
      metaLg: { fontSize: 15, fontWeight: 600, color: 'rgba(255,255,255,0.9)', lineHeight: 22, align: 'center' },
      symMd: { fontSize: 20, fontWeight: 800, color: '#ffffff', lineHeight: 28, align: 'center' },
      metaMd: { fontSize: 12.5, fontWeight: 500, color: 'rgba(255,255,255,0.88)', lineHeight: 18, align: 'center' },
      symSm: { fontSize: 14, fontWeight: 700, color: '#ffffff', lineHeight: 20, align: 'center', verticalAlign: 'middle' },
      metaSm: { fontSize: 11, color: 'rgba(255,255,255,0.84)', lineHeight: 15, align: 'center' },
      symXs: { fontSize: 12, fontWeight: 700, color: '#ffffff', lineHeight: 16, align: 'center' },
    };
    const iconKey = new Map<string, string>();
    treemapData.forEach((d, idx) => {
      if (d.name !== OTHER && d.weight >= 0.08) {
        const k = `dt${idx}`;
        const sz = d.weight >= 0.35 ? 40 : d.weight >= 0.14 ? 26 : 16;
        iconKey.set(d.name, k);
        rich[k] = {
          width: sz,
          height: sz,
          align: 'center',
          verticalAlign: 'middle',
          backgroundColor: { image: getTickerLogoUri(d.name) },
        };
      }
    });
    return {
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { name: string; value: number; data: { weight: number } }) => {
          const head = p.name === OTHER ? `<strong>${t('dash.other')}</strong>` : tickerTooltipTitle(p.name);
          return `${head}<br/>฿${money(p.value, locale)} · ${pct(p.data.weight, locale)}`;
        },
      },
      series: [
        {
          type: 'treemap',
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          // Pinned to the canvas edges: width/height 100% with the default centring drew the map offset down and
          // to the right, cutting off the last column on a phone.
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          labelLayout: treemapCenterLayout(rich),
          label: {
            position: 'inside',
            align: 'center',
            verticalAlign: 'middle',
            padding: [0, 4],
            color: '#fff',
            formatter: (p: { name: string; data?: { weight?: number } }) => {
              const lbl = p.name === OTHER ? t('dash.other') : formatOptionLabel(p.name, true);
              const w = p.data?.weight ?? 0;
              const pctTxt = pct(w, locale, 1);
              const ik = iconKey.get(p.name);
              if (w >= 0.35) return `${ik ? `{${ik}|}\n` : ''}{symLg|${lbl}}\n{metaLg|${pctTxt}}`;
              if (w >= 0.14) return `${ik ? `{${ik}|}\n` : ''}{symMd|${lbl}}\n{metaMd|${pctTxt}}`;
              if (w >= 0.08) return `${ik ? `{${ik}|} ` : ''}{symSm|${lbl}}\n{metaSm|${pctTxt}}`;
              if (w >= 0.05) return `{symSm|${lbl}}\n{metaSm|${pctTxt}}`;
              return `{symXs|${lbl}}`;
            },
            rich,
          },
          itemStyle: { borderColor: theme.card, borderWidth: 2, gapWidth: 2, borderRadius: 6 },
          data: treemapData,
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treemapData, theme, locale, t, logoVer]);
  const levelTone = c?.level === 'CONCENTRATED' ? 'negative' : c?.level === 'MODERATE' ? 'warn' : 'positive';
  return (
    <ChartCard
      id="treemap"
      title={t('dash.treemap.title')}
      info={t('dash.treemap.info')}
      empty={!c ? t('dash.empty.noHoldings') : null}
      extra={
        c && (
          <span className="flex flex-wrap gap-1" data-testid="concentration-badges">
            <Badge tone={levelTone}>
              HHI {Math.round(c.hhi).toLocaleString(locale)} · {t(`dash.treemap.level.${c.level}`)}
            </Badge>
            <Badge>N≈{maskCount(c.effectiveN.toFixed(1))}</Badge>
            <Badge>
              Top1 {pct(c.top1, locale, 0)} · Top3 {pct(c.top3, locale, 0)} · Top5 {pct(c.top5, locale, 0)}
            </Badge>
          </span>
        )
      }
      table={() => ({
        columns: [t('dash.col.symbol'), t('dash.col.costTHB'), t('dash.col.weight')],
        rows: (c?.weights ?? []).map((w) => [w.symbol, money(Number(w.costBasisTHB), locale), pct(w.weight, locale)]),
      })}
    >
      {(ref) => (
        <EChart
          ref={ref}
          option={option}
          height={chartHeight(phone, 300)}
          label={t('dash.treemap.title')}
          theme={theme}
          onClick={(p) => {
            if (p.name) openTickerDrawer(p.name);
          }}
          testId="chart-treemap"
        />
      )}
    </ChartCard>
  );
}

/** #13 Money flow (cost basis, THB): invested → each ticker → sold / still held. */
export function SankeyWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const label = useCallback(
    (n: string) =>
      n === SANKEY_IN
        ? t('dash.sankey.in')
        : n === SANKEY_SOLD
          ? t('dash.sankey.sold')
          : n === SANKEY_HELD
            ? t('dash.sankey.held')
            : n === OTHER
              ? t('dash.other')
              : formatOptionLabel(n, true),
    [t],
  );
  const option = useMemo(
    () => ({
      tooltip: {
        ...tooltipStyle(theme),
        formatter: (p: { dataType?: string; name?: string; value?: number; data?: { source?: string; target?: string } }) => {
          const val = `฿${money(Number(p.value ?? 0), locale)}`;
          const isSpecial = (n: string) => n === SANKEY_IN || n === SANKEY_SOLD || n === SANKEY_HELD || n === OTHER;
          const fmtNode = (n: string) => (isSpecial(n) ? label(n) : tickerTooltipTitle(n));
          if (p.dataType === 'edge' && p.data?.source && p.data?.target) {
            return `${fmtNode(p.data.source)} → ${fmtNode(p.data.target)}: <b>${val}</b>`;
          }
          const nm = p.name ?? '';
          return `${fmtNode(nm)}: <b>${val}</b>`;
        },
      },
      series: [
        {
          type: 'sankey',
          left: 8,
          right: phone ? 70 : 110,
          top: 8,
          bottom: 8,
          nodeGap: 6,
          emphasis: { focus: 'adjacency' },
          label: { color: theme.fg, fontSize: 11, formatter: (p: { name: string }) => label(p.name) },
          // Dozens of small holdings stacked their names into an unreadable pile; those keep their tooltip only.
          labelLayout: { hideOverlap: true },
          lineStyle: { color: 'gradient', opacity: 0.35 },
          data: m.sankey.nodes.map((n) => ({
            name: n.name,
            ...(n.name === SANKEY_SOLD ? { itemStyle: { color: theme.accent } } : {}),
            ...(n.name === SANKEY_HELD ? { itemStyle: { color: theme.primary } } : {}),
            ...(n.name === SANKEY_IN ? { itemStyle: { color: theme.muted } } : {}),
            ...(n.name === OTHER ? { itemStyle: { color: theme.muted } } : {}),
            ...(n.name !== SANKEY_IN && n.name !== SANKEY_SOLD && n.name !== SANKEY_HELD && n.name !== OTHER
              ? { itemStyle: { color: colorOf(m.colors, theme, n.name) } }
              : {}),
          })),
          links: m.sankey.links,
        },
      ],
    }),
    [m.sankey, theme, locale, phone, label, m.colors],
  );
  const tickers = m.sankey.nodes.length - 3;
  return (
    <ChartCard
      id="sankey"
      title={t('dash.sankey.title')}
      info={t('dash.sankey.info')}
      empty={m.sankey.links.length === 0 ? t('dash.empty.noHoldings') : null}
      table={() => ({
        columns: [t('dash.sankey.from'), t('dash.sankey.to'), t('dash.col.costTHB')],
        rows: m.sankey.links.map((l) => [label(l.source), label(l.target), money(l.value, locale)]),
      })}
    >
      {(ref) => (
        <>
          <EChart
            ref={ref}
            option={option}
            height={Math.max(chartHeight(phone, 320), Math.min(900, tickers * 22))}
            label={t('dash.sankey.title')}
            theme={theme}
            testId="chart-sankey"
          />
          <p className="mt-2 text-xs text-muted-foreground">{t('dash.sankey.note')}</p>
        </>
      )}
    </ChartCard>
  );
}

/** #11 Where the money went: by exchange and by sector (bundled ticker → sector table). */
export function BreakdownWidget({ m, theme, locale, phone }: WidgetProps) {
  const { t } = useTranslation();
  const sectorName = useSectorName();
  const exchangeData = useMemo(
    () =>
      m.exchanges.map((x, idx) => ({
        name: x.name,
        value: x.value,
        color: theme.palette[idx % theme.palette.length]!,
      })),
    [m.exchanges, theme.palette],
  );
  const sectorData = useMemo(
    () =>
      m.sectors.map((s) => ({
        name: sectorName(s.name),
        value: s.value,
        color: sectorColor(s.name),
      })),
    [m.sectors, sectorName],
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
          `${p.name}: ${money(p.value, locale)} (${p.percent.toFixed(1)}%)`,
      },
      title: [
        {
          text: t('dash.breakdown.exchange'),
          left: at(0)[0],
          top: 2,
          textAlign: 'center',
          textStyle: { color: theme.muted, fontSize: 12, fontWeight: 600 },
        },
        {
          text: t('dash.breakdown.sector'),
          left: at(1)[0],
          top: 2,
          textAlign: 'center',
          textStyle: { color: theme.muted, fontSize: 12, fontWeight: 600 },
        },
        ...centerStat(exchangeData, 0),
        ...centerStat(sectorData, 1),
      ],
      series: [pie(exchangeData, at(0)), pie(sectorData, at(1))],
    };
  }, [exchangeData, sectorData, theme, locale, phone, t]);
  return (
    <ChartCard
      id="breakdown"
      title={t('dash.breakdown.title', { ccy: m.currency })}
      info={t('dash.breakdown.info')}
      empty={m.exchanges.length === 0 ? t('dash.empty.noBuys') : null}
      table={() => ({
        columns: [t('dash.breakdown.group'), t('dash.col.name'), t('dash.col.amount', { ccy: m.currency })],
        rows: [
          ...m.exchanges.map((x) => [t('dash.breakdown.exchange'), x.name, money(x.value, locale)]),
          ...m.sectors.map((x) => [t('dash.breakdown.sector'), sectorName(x.name), money(x.value, locale)]),
        ],
      })}
    >
      {(ref) => (
        <div className="flex flex-1 flex-col justify-between">
          <EChart
            ref={ref}
            option={option}
            height={phone ? 175 : 190}
            label={t('dash.breakdown.title', { ccy: m.currency })}
            theme={theme}
            testId="chart-breakdown"
          />
          <DualDonutLegend left={exchangeData} right={sectorData} otherLabel={t('dash.other')} />
        </div>
      )}
    </ChartCard>
  );
}

const SPARK_W = 240;
const SPARK_H = 36;
const ROWS = 12;

/** One ticker's own buy prices (dots sized by amount) against its average cost line. */
function Sparkline({
  row,
  color,
  theme,
}: {
  row: WidgetProps['m']['timeline'][number];
  color: string;
  theme: WidgetProps['theme'];
}) {
  const [x0, x1] = [row.buys[0]![0], row.buys.at(-1)![0]];
  const t0 = Date.parse(x0);
  const span = Math.max(1, Date.parse(x1) - t0);
  const ys = [...row.buys.map((b) => b[1]), ...row.avg.map((a) => a[1])];
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const x = (d: string) => 4 + ((Date.parse(d) - t0) / span) * (SPARK_W - 8);
  const y = (v: number) => (hi === lo ? SPARK_H / 2 : 4 + (1 - (v - lo) / (hi - lo)) * (SPARK_H - 8));
  const maxAmt = Math.max(...row.buys.map((b) => b[2]));
  return (
    <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} className="h-9 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline
        fill="none"
        stroke={theme.muted}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        points={row.avg
          .filter(([d]) => d >= x0)
          .map(([d, v]) => `${x(d)},${y(v)}`)
          .join(' ')}
      />
      {row.buys.map(([d, p, a], i) => (
        <circle key={i} cx={x(d)} cy={y(p)} r={1.5 + 2.5 * Math.sqrt(a / maxAmt)} fill={color} fillOpacity={0.8} />
      ))}
    </svg>
  );
}

/** #4 Ticker timeline: every buy on the time axis vs the running average cost, one row per ticker. */
export function TimelineWidget({ m, theme, locale }: WidgetProps) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const rows = all ? m.timeline : m.timeline.slice(0, ROWS);
  return (
    <ChartCard
      id="timeline"
      title={t('dash.timeline.title')}
      info={t('dash.timeline.info')}
      empty={m.timeline.length === 0 ? t('dash.empty.noBuys') : null}
      table={() => ({
        columns: [
          t('dash.col.symbol'),
          t('dash.col.buys'),
          t('dash.col.amount', { ccy: m.currency }),
          t('dash.timeline.lastAvg'),
        ],
        rows: m.timeline.map((r) => [
          r.symbol,
          maskCount(r.buys.length),
          money(r.invested, locale),
          r.avg.at(-1) ? money(r.avg.at(-1)![1], locale, 4) : '–',
        ]),
      })}
    >
      {() => (
        <div>
          <ul className="divide-y" data-testid="timeline-rows">
            {rows.map((r) => (
              <li key={r.symbol}>
                <button
                  type="button"
                  onClick={() => openTickerDrawer(r.symbol)}
                  className="grid w-full grid-cols-[6.5rem_1fr_auto] items-center gap-2 py-1.5 text-left hover:bg-muted/50"
                  title={t('dash.timeline.open', { symbol: formatOptionLabel(r.symbol, false) })}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <TickerLogo symbol={r.symbol} size="xs" />
                    <span className="truncate text-sm font-medium">{formatOptionLabel(r.symbol, true)}</span>
                  </span>
                  <Sparkline row={r} color={colorOf(m.colors, theme, r.symbol)} theme={theme} />
                  <span className="num text-xs text-muted-foreground">{maskCount(r.buys.length)}×</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{t('dash.timeline.legend')}</span>
            {m.timeline.length > ROWS && (
              <button type="button" className="font-medium text-primary underline" onClick={() => setAll((v) => !v)}>
                {all ? t('dash.timeline.fewer') : t('dash.timeline.all', { count: m.timeline.length })}
              </button>
            )}
          </p>
        </div>
      )}
    </ChartCard>
  );
}
