import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { echarts, type ChartOption, type ECharts } from './echarts';
import type { ChartTheme } from './theme';
import { usePrefs } from '@/app/prefs';
import { prewarm } from '@/lib/prewarm';
import { maskAxis, maskMoney, numbersMasked } from '@/lib/maskState';
import { compactAxisTooltip, isTouchPointer, touchTooltipPosition } from './touchTooltip';
import { tooltipValue } from '../fmt';

export interface EChartHandle {
  /** PNG of the chart as a data: URL (for "export PNG"). */
  toPng(): string | null;
}

interface EChartProps {
  option: ChartOption;
  height: number;
  /** Allow the chart canvas to flex-grow cleanly when its parent Bento card is stretched to match a taller sibling. */
  fill?: boolean;
  /** Accessible name; the chart's data is also available as a table in its card (spec §10.4). */
  label: string;
  theme: ChartTheme;
  onClick?: (params: { name?: string; value?: unknown; data?: unknown; seriesName?: string }) => void;
  testId?: string;
  /**
   * Mask mode: blur the whole chart instead of masking its numbers. For charts whose own formatters don't go through
   * the masked dashboard formatters (the Tax page's).
   */
  blurWhenMasked?: boolean;
}

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : v && typeof v === 'object' ? [v as Obj] : []);
const VALUE_AXES = new Set(['value', 'log', undefined]);

/**
 * Mask mode (spec §9.2) for a chart: shapes stay, every number on it becomes a placeholder. Custom formatters already
 * print placeholders (dashboard fmt.ts); this covers what ECharts would print by itself — value-axis labels, default
 * tooltips, visual-map ends, bar labels and mark lines.
 */
function maskOption(option: ChartOption): ChartOption {
  const o = option as Obj;
  const axes = (key: string) =>
    list(o[key]).map((a) =>
      VALUE_AXES.has(a['type'] as string | undefined) && a['type'] !== 'category'
        ? { ...a, axisLabel: { ...(a['axisLabel'] as Obj | undefined), formatter: (v: unknown) => maskAxis(v) } }
        : a,
    );
  const tooltip = o['tooltip'] as Obj | undefined;
  return {
    ...o,
    ...(o['xAxis'] ? { xAxis: axes('xAxis') } : {}),
    ...(o['yAxis'] ? { yAxis: axes('yAxis') } : {}),
    ...(tooltip && !tooltip['formatter']
      ? { tooltip: { ...tooltip, valueFormatter: (v: unknown) => maskMoney(v) } }
      : {}),
    ...(o['visualMap']
      ? {
          visualMap: list(o['visualMap']).map((v) => ({
            ...v,
            formatter: (v: unknown) => maskAxis(v),
            text: undefined,
          })),
        }
      : {}),
    series: list(o['series']).map((s) => {
      const label = s['label'] as Obj | undefined;
      const markLine = s['markLine'] as Obj | undefined;
      const fmt = label?.['formatter'];
      // A template label that prints a value ({c}, {d} percent, {@dim}) keeps just the name; a bar's default label
      // (its value) becomes the placeholder.
      const masked =
        typeof fmt === 'string' && /\{[cd@]/.test(fmt)
          ? { label: { ...label, formatter: '{b}' } }
          : label?.['show'] && !fmt && s['type'] === 'bar'
            ? { label: { ...label, formatter: (p: { value?: unknown }) => maskAxis(p.value) } }
            : {};
      return {
        ...s,
        ...masked,
        ...(markLine
          ? {
              markLine: {
                ...markLine,
                label: {
                  ...(markLine['label'] as Obj | undefined),
                  formatter: (p: { value?: unknown }) => maskAxis(p.value),
                },
              },
            }
          : {}),
      };
    }),
  } as ChartOption;
}

/**
 * On touch screens: let the tooltip float outside the chart (not confined to it) and keep it clear of the finger.
 * Charts that set their own `position` keep it.
 *
 * Not `appendTo: 'body'`: zrender caches its page↔chart transforms per element and the forward/inverse pair share one
 * "has it moved?" check, so after a scroll the inverse one goes stale and a body-hosted tooltip lands off by the scroll
 * distance. Kept inside the chart's own box, ECharts uses our chart-local coordinates as they are.
 */
function touchTooltip(option: ChartOption, dom: () => HTMLElement | null): ChartOption {
  const o = option as Obj;
  const tooltip = o['tooltip'] as Obj | undefined;
  if (!tooltip || tooltip['position'] !== undefined) return option;
  const position = (
    point: [number, number],
    _p: unknown,
    _el: unknown,
    _r: unknown,
    size: { contentSize: [number, number] },
  ) => {
    const r = dom()?.getBoundingClientRect() ?? { left: 0, top: 0 };
    // Not `innerWidth`: on mobile Chrome it grows with any content that sticks out past the screen, so a tooltip
    // clamped to it can itself stick out and widen the page further (user feedback: the page scrolled sideways).
    // The root's clientWidth is the screen width the page was laid out for and does not grow.
    return touchTooltipPosition(point, size.contentSize, r, {
      width: document.documentElement.clientWidth || innerWidth,
      height: innerHeight,
    });
  };
  // Empty rows dropped — but not in mask mode, where which rows are empty is itself something the mask hides.
  const valueFormatter = tooltip['valueFormatter'];
  const compact =
    tooltip['trigger'] === 'axis' && !tooltip['formatter'] && !numbersMasked()
      ? {
          formatter: compactAxisTooltip(
            typeof valueFormatter === 'function' ? (valueFormatter as (v: unknown) => string) : tooltipValue,
          ),
        }
      : {};
  return {
    ...o,
    tooltip: {
      ...tooltip,
      ...compact,
      confine: false,
      position,
      padding: [6, 8],
      // A tooltip wider than the screen wraps instead of running off it.
      extraCssText: `${(tooltip['extraCssText'] as string | undefined) ?? ''};max-width:calc(100vw - 16px);white-space:normal;`,
      textStyle: { ...(tooltip['textStyle'] as Obj | undefined), fontSize: 11 },
    },
  } as ChartOption;
}

/** The user asked the system for less motion. */
export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A canvas ECharts instance that follows its container's size and the app theme. */
export const EChart = forwardRef<EChartHandle, EChartProps>(function EChart(
  { option, height, fill, label, theme, onClick, testId, blurWhenMasked },
  ref,
) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const click = useRef(onClick);
  const lastSize = useRef({ w: 0, h: 0 });
  const prevSig = useRef<string | null>(null);
  // Re-drawn on toggle: formatters read the mask flag when the chart draws.
  const mask = usePrefs((s) => s.mask);
  const drawnMask = useRef(mask);
  // Off screen, a new option waits here and is drawn when the chart comes back into view: a filter or currency
  // switch then redraws only the charts the user can see, not every chart scrolled past (one long task each).
  const onScreen = useRef(true);
  const pending = useRef<(() => void) | null>(null);
  const flush = () => {
    const draw = pending.current;
    pending.current = null;
    draw?.();
  };
  useEffect(() => {
    click.current = onClick;
  });

  useEffect(() => {
    if (!box.current) return;
    const el = box.current;
    lastSize.current = { w: el.clientWidth, h: el.clientHeight };
    prevSig.current = null;
    const c = echarts.init(el, undefined, { renderer: 'canvas' });
    chart.current = c;
    c.on('click', (p) => click.current?.(p as Parameters<NonNullable<EChartProps['onClick']>>[0]));
    // Skip the redundant initial ResizeObserver callback when dimensions didn't change — calling c.resize() 1 frame
    // after init cancels ECharts' entry sweep/grow animation!
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0 && (w !== lastSize.current.w || h !== lastSize.current.h)) {
        lastSize.current = { w, h };
        c.resize();
      }
    });
    ro.observe(el);
    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(
            (entries) => {
              onScreen.current = entries.some((e) => e.isIntersecting);
              if (onScreen.current) flush();
            },
            { rootMargin: '200px 0px' },
          );
    io?.observe(el);
    // On touch the tooltip can hang outside the chart over other content: a tap anywhere else on the page dismisses it.
    const dismiss = (e: TouchEvent) => {
      if (!el.contains(e.target as Node)) c.dispatchAction({ type: 'hideTip' });
    };
    document.addEventListener('touchstart', dismiss, { passive: true });
    return () => {
      document.removeEventListener('touchstart', dismiss);
      ro.disconnect();
      io?.disconnect();
      pending.current = null;
      prevSig.current = null;
      c.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const masked = numbersMasked() && !blurWhenMasked ? maskOption(option) : option;
    const shown = isTouchPointer() ? touchTooltip(masked, () => box.current) : masked;
    // Toggling mask mode swaps labels only: redraw in place, without replaying the entry animation (no flicker).
    const maskToggled = drawnMask.current !== mask;
    drawnMask.current = mask;
    const sObj = shown as Obj;
    const sig = list(sObj['series'])
      .map((s) => `${String(s['type'] ?? '')}:${String(s['name'] ?? '')}`)
      .join('|');
    pending.current = () => {
      const sameStructure = prevSig.current !== null && prevSig.current === sig;
      prevSig.current = sig;
      chart.current?.setOption(
        {
          animation: !reducedMotion() && !maskToggled,
          animationDuration: 720,
          animationEasing: 'cubicOut',
          animationDurationUpdate: 420,
          animationEasingUpdate: 'cubicOut',
          aria: { enabled: true, label: { description: label } },
          color: theme.palette,
          textStyle: { color: theme.fg, fontFamily: getComputedStyle(document.body).fontFamily, fontWeight: 400 },
          backgroundColor: 'transparent',
          ...shown,
        },
        { notMerge: !sameStructure },
      );
    };
    if (onScreen.current) flush();
    // Off screen: drawn ahead while the guided tour waits on a stop (see prewarm), else when it scrolls into view.
    else return prewarm(flush);
  }, [option, theme, label, mask, blurWhenMasked]);

  // Stable handle (deps!): the card keeps it in state, so a new object per render would loop.
  useImperativeHandle(
    ref,
    () => ({
      toPng: () => {
        flush();
        return chart.current?.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: theme.card }) ?? null;
      },
    }),
    [theme.card],
  );

  if (fill) {
    return (
      <div style={{ minHeight: height }} className="relative w-full flex-1">
        <div
          ref={box}
          className="absolute inset-0"
          role="img"
          aria-label={label}
          data-testid={testId}
          data-money={blurWhenMasked ? '' : undefined}
        />
      </div>
    );
  }

  return (
    <div
      ref={box}
      style={{ height }}
      className="w-full"
      role="img"
      aria-label={label}
      data-testid={testId}
      data-money={blurWhenMasked ? '' : undefined}
    />
  );
});
