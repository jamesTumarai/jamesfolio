import { useSyncExternalStore } from 'react';

/** Colours ECharts needs, read from the app's CSS tokens so charts follow light/dark mode (spec §10.4). */
export interface ChartTheme {
  dark: boolean;
  fg: string;
  muted: string;
  border: string;
  card: string;
  primary: string;
  accent: string;
  positive: string;
  negative: string;
  info: string;
  /** 10 colour-blind-safe series colours: Okabe-Ito, extended (spec §10.4). */
  palette: string[];
}

const OKABE_ITO = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442'];
const EXTRA_LIGHT = ['#332288', '#882255', '#44AA99'];
const EXTRA_DARK = ['#AA99EE', '#EE88BB', '#77DDCC'];

let probe: CanvasRenderingContext2D | null | undefined;

/**
 * Tokens are OKLCH; ECharts' colour maths (gradients, visualMap) only understands sRGB, so each token is painted
 * on a 1×1 canvas and read back as rgb().
 */
function rgb(cssColor: string, fallback: string): string {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!probe || !cssColor) return fallback;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = fallback;
  probe.fillStyle = cssColor;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

function read(): ChartTheme {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => rgb(style.getPropertyValue(name).trim(), fallback);
  const dark = document.documentElement.classList.contains('dark');
  return {
    dark,
    fg: v('--foreground', dark ? '#eeeeee' : '#222222'),
    muted: v('--muted-foreground', '#777777'),
    border: v('--border', dark ? '#333333' : '#dddddd'),
    card: v('--card', dark ? '#1b1f22' : '#ffffff'),
    primary: v('--primary', '#0f766e'),
    accent: v('--accent', '#e69f00'),
    positive: v('--positive', '#009e73'),
    negative: v('--negative', '#d55e00'),
    info: v('--info', '#56b4e9'),
    palette: [...OKABE_ITO.map((c) => (dark && c === '#0072B2' ? '#3D9BE0' : c)), ...(dark ? EXTRA_DARK : EXTRA_LIGHT)],
  };
}

let cached: ChartTheme | null = null;
let key = '';
function snapshot(): ChartTheme {
  const k = document.documentElement.className;
  if (!cached || k !== key) {
    key = k;
    cached = read();
  }
  return cached;
}

function subscribe(onChange: () => void): () => void {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => obs.disconnect();
}

/** Convert an `rgb(r, g, b)` or `#rrggbb` theme colour into `rgba(r, g, b, alpha)` for ECharts. */
export function withAlpha(color: string, alpha: number): string {
  const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(color.trim());
  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alpha})`;
  const h = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (h?.[1]) {
    const n = parseInt(h[1], 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  return color;
}

/** The chart theme, re-read whenever the html element's class (light/dark) changes. */
export function useChartTheme(): ChartTheme {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * ECharts `treemap` forces `textEl.style.height = rect.height` in `beforeUpdate`, which makes ZRender's rich-text
 * layout start drawing at the top edge (`y = 0`) even with `verticalAlign: 'middle'`. This `labelLayout` callback
 * sums the exact line heights of the formatted rich tokens and shifts the text by `dy` so every tile sits dead-center.
 */
export function treemapCenterLayout(rich: Record<string, Record<string, unknown>>) {
  const tokenHeight = (tag: string): number => {
    const r = rich[tag];
    if (!r) return 14;
    if (typeof r.lineHeight === 'number') return r.lineHeight;
    if (typeof r.height === 'number') return r.height;
    if (typeof r.fontSize === 'number') return Math.round(r.fontSize * 1.3);
    return 14;
  };
  return (params: { rect?: { width: number; height: number }; text?: string }) => {
    const h = params.rect?.height ?? 0;
    const w = params.rect?.width ?? 0;
    if (h <= 0 || w <= 0) return {};
    const lines = (params.text ?? '').split('\n');
    let contentH = 0;
    for (const line of lines) {
      let lh = 0;
      const re = /\{([a-zA-Z0-9_]+)\|/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line)) !== null) {
        if (m[1]) lh = Math.max(lh, tokenHeight(m[1]));
      }
      contentH += lh || 14;
    }
    const dy = Math.max(0, Math.round((h - contentH) / 2));
    return { dy };
  };
}
