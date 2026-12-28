import type { ChartOption } from './echarts';
import type { ChartTheme } from './theme';
import { tooltipStyle } from '../fmt';
import { getTickerLogoUri, tickerTooltipTitle } from '@/lib/tickerLogos';
import { formatOptionLabel } from '@/domain/options';

export interface DonutSlice {
  name: string;
  value: number;
  color?: string;
}

const OTHER_NAMES = new Set(['อื่นๆ', 'อื่น ๆ', 'Others', 'Other']);

export interface CleanDonutParams {
  data: DonutSlice[];
  theme: ChartTheme;
  centerText: string;
  centerSubtext: string;
  formatValue: (value: number) => string;
  /** When true, renders dynamic stock logos in the legend & tooltip (skipping 'อื่นๆ'/'Others'). */
  tickerLogos?: boolean;
  /** Cap visible legend rows before folding remainder into 'อื่นๆ' (caller may already fold). */
  compact?: boolean;
}

/**
 * Clean, zero-collision single donut chart: ring on the left with centered KPI readout,
 * crisp vertical legend with percentage (and optional dynamic stock logos) on the right.
 * Eliminates tangled spider-leg callout labels across every screen size and slice count.
 */
export function buildCleanDonut({
  data,
  theme,
  centerText,
  centerSubtext,
  formatValue,
  tickerLogos = false,
  compact = false,
}: CleanDonutParams): ChartOption {
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0);
  const pctMap = new Map<string, string>();
  for (const d of data) {
    const share = total > 0 ? (Math.max(0, d.value) / total) * 100 : 0;
    pctMap.set(d.name, `${share.toFixed(1)}%`);
  }

  const nmWidth = tickerLogos ? 80 : 148;
  const maxChars = tickerLogos ? 11 : 20;
  const clip = (s: string) => (s.length > maxChars ? `${s.slice(0, maxChars - 1)}…` : s);

  const rich: Record<string, Record<string, unknown>> = {
    nm: {
      color: theme.fg,
      fontSize: 12,
      fontWeight: 500,
      width: nmWidth,
      verticalAlign: 'middle',
    },
    nmPlain: {
      color: theme.fg,
      fontSize: 12,
      fontWeight: 500,
      width: nmWidth + 19,
      verticalAlign: 'middle',
    },
    pc: {
      color: theme.muted,
      fontSize: 11.5,
      fontWeight: 600,
      align: 'right',
      width: 48,
      verticalAlign: 'middle',
    },
  };

  const iconKey = new Map<string, string>();
  if (tickerLogos) {
    data.forEach((d, idx) => {
      if (!OTHER_NAMES.has(d.name) && !d.name.includes(' ')) {
        const k = `dn${idx}`;
        iconKey.set(d.name, k);
        rich[k] = {
          width: 15,
          height: 15,
          verticalAlign: 'middle',
          backgroundColor: { image: getTickerLogoUri(d.name) },
        };
      }
    });
  }

  const cx = tickerLogos ? '30%' : '27%';
  const tx = tickerLogos ? '29.5%' : '26.5%';
  const legendLeft = tickerLogos ? '58%' : '52%';

  return {
    tooltip: {
      ...tooltipStyle(theme),
      trigger: 'item',
      formatter: (p: { name?: string; value?: number; percent?: number }) => {
        const nm = p.name ?? '';
        const isTicker = tickerLogos && nm && !OTHER_NAMES.has(nm) && !nm.includes(' ');
        const head = isTicker ? tickerTooltipTitle(nm) : `<strong>${nm}</strong>`;
        return `${head}<br/>${formatValue(Number(p.value ?? 0))} (${(p.percent ?? 0).toFixed(1)}%)`;
      },
    },
    title: {
      text: centerText,
      subtext: centerSubtext,
      left: tx,
      top: compact ? '40%' : '42%',
      textAlign: 'center',
      itemGap: 3,
      textStyle: { color: theme.fg, fontSize: compact ? 15 : 17, fontWeight: 700 },
      subtextStyle: { color: theme.muted, fontSize: 11 },
    },
    legend: {
      type: 'scroll',
      orient: 'vertical',
      left: legendLeft,
      right: 4,
      top: 'middle',
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: data.length >= 7 ? 7 : 10,
      pageIconColor: theme.muted,
      pageTextStyle: { color: theme.muted, fontSize: 10 },
      formatter: (name: string) => {
        const raw = tickerLogos && !OTHER_NAMES.has(name) ? formatOptionLabel(name, true) : name;
        const display = clip(raw);
        const pctStr = pctMap.get(name) ?? '';
        const ik = iconKey.get(name);
        if (ik) return `{${ik}|} {nm|${display}}{pc|${pctStr}}`;
        return `{${tickerLogos ? 'nmPlain' : 'nm'}|${display}}{pc|${pctStr}}`;
      },
      textStyle: { rich },
    },
    series: [
      {
        type: 'pie',
        radius: tickerLogos ? ['55%', '79%'] : ['52%', '74%'],
        center: [cx, '50%'],
        padAngle: 1.5,
        animationType: 'expansion',
        animationEasing: 'cubicOut',
        animationDuration: 780,
        animationDurationUpdate: 450,
        itemStyle: { borderRadius: 5, borderColor: theme.card, borderWidth: 2 },
        emphasis: { scale: true, scaleSize: 4 },
        label: { show: false },
        labelLine: { show: false },
        data: data.map((d) => ({
          name: d.name,
          value: d.value,
          ...(d.color ? { itemStyle: { color: d.color } } : {}),
        })),
      },
    ],
  };
}

export interface LegendItem {
  name: string;
  value: number;
  color: string;
}

function foldTop(items: LegendItem[], otherLabel: string, maxRows = 5): { name: string; pct: number; color: string }[] {
  const sorted = [...items].filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const sum = sorted.reduce((s, x) => s + x.value, 0);
  if (sum <= 0) return [];
  const head = sorted.slice(0, maxRows);
  const rest = sorted.slice(maxRows);
  const out = head.map((x) => ({ name: x.name, pct: (x.value / sum) * 100, color: x.color }));
  if (rest.length > 0) {
    const restSum = rest.reduce((s, x) => s + x.value, 0);
    out.push({ name: otherLabel, pct: (restSum / sum) * 100, color: '#71717a' });
  }
  return out;
}

/**
 * Clean 2-column structured legend placed directly below dual-donut charts (`BreakdownWidget`, `ThemeWeightWidget`).
 * Aligns each legend column under its respective donut with color dot, truncated name, and tabular percentage.
 */
export function DualDonutLegend({
  left,
  right,
  otherLabel,
}: {
  left: LegendItem[];
  right: LegendItem[];
  otherLabel: string;
}) {
  const leftRows = foldTop(left, otherLabel, 5);
  const rightRows = foldTop(right, otherLabel, 5);
  const renderCol = (rows: { name: string; pct: number; color: string }[]) => (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.name} className="flex items-center justify-between gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} aria-hidden />
            <span className="truncate text-foreground/90">{r.name}</span>
          </span>
          <span className="num shrink-0 font-medium text-muted-foreground">{r.pct.toFixed(1)}%</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-6 border-t border-border/50 pt-3">
      {renderCol(leftRows)}
      {renderCol(rightRows)}
    </div>
  );
}
