import { useSyncExternalStore } from 'react';
import { formatOptionLabel, OPTIONS_BUCKET, parseOptionSymbol } from '@/domain/options';

/**
 * Hybrid Retina-HD (128×128) Stock, ETF & Option Logo Engine:
 * 1. Instant 128×128 crisp vector SVG fallback (100% offline-ready, zero broken icons).
 * 2. Automatic upgrade to real official company logos via FMP (`images.financialmodelingprep.com`, CORS `*`),
 *    composited at 128×128 onto an auto-contrasted squircle badge (white for dark marks like RKLB/PLTR/VOO,
 *    matte carbon for white-ink marks like AMZN, edge-to-edge clip for full-bleed tiles like CFLT/META),
 *    plus Call/Put corner pill overlay for OCC options — cached in memory for zero-flicker reuse across both
 *    React `<TickerLogo />` and ECharts canvases.
 */

interface BrandSpec {
  bg: string;
  fg?: string;
  /** Inner SVG markup inside a 32×32 viewBox. */
  svg?: string;
  /** Short monogram if no custom path is provided. */
  text?: string;
}

const BRANDS: Record<string, BrandSpec> = {
  // Big Tech & Semiconductors
  AAPL: {
    bg: '#18181b',
    svg: '<path fill="#ffffff" d="M21.2 16.9c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.8-3.5.8-.7 0-1.9-.8-3.1-.8-1.6 0-3 .9-3.8 2.4-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.8 3-.8s1.8.8 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6-.1 0-2.4-.9-2.4-3.7zm-2.3-6.8c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z"/>',
  },
  MSFT: {
    bg: '#16181d',
    svg: '<rect x="7" y="7" width="8.2" height="8.2" rx="1" fill="#f25022"/><rect x="16.8" y="7" width="8.2" height="8.2" rx="1" fill="#7fba00"/><rect x="7" y="16.8" width="8.2" height="8.2" rx="1" fill="#00a4ef"/><rect x="16.8" y="16.8" width="8.2" height="8.2" rx="1" fill="#ffb900"/>',
  },
  NVDA: {
    bg: '#76b900',
    svg: '<path fill="#ffffff" d="M6.5 16.3s3.2-5 9.5-5c2.7 0 5.1 1 6.8 2.5l-2.3 1.8c-1.2-1-2.8-1.6-4.5-1.6-3.7 0-6 2.7-6 2.7s2.1 2.8 5.9 2.8c2.4 0 4.3-1.2 5.2-2.2h-4.7v-2.2h8.1c.1.5.2 1.1.2 1.7 0 4.2-3.4 7.5-8.8 7.5-6.1 0-9.4-5.2-9.4-8z"/>',
  },
  GOOGL: {
    bg: '#ffffff',
    svg: '<path fill="#ea4335" d="M16 11.2c1.4 0 2.6.5 3.6 1.4l2.7-2.7C20.6 8.3 18.5 7.4 16 7.4c-3.4 0-6.3 1.9-7.8 4.8l3.2 2.5c.8-2.1 2.5-3.5 4.6-3.5z"/><path fill="#4285f4" d="M24.4 16.2c0-.6-.1-1.3-.2-1.9H16v3.7h4.7c-.2 1.1-.9 2-1.8 2.6l2.9 2.3c1.7-1.6 2.6-3.9 2.6-6.7z"/><path fill="#fbbc05" d="M11.4 17.5c-.2-.5-.3-1-.3-1.5s.1-1 .3-1.5l-3.2-2.5c-.6 1.2-1 2.6-1 4s.4 2.8 1 4l3.2-2.5z"/><path fill="#34a853" d="M16 24.6c2.4 0 4.4-.8 5.9-2.1l-2.9-2.3c-.8.5-1.8.9-3 .9-2.1 0-3.8-1.4-4.6-3.4l-3.2 2.5c1.5 2.9 4.4 4.4 7.8 4.4z"/>',
  },
  GOOG: {
    bg: '#ffffff',
    svg: '<path fill="#ea4335" d="M16 11.2c1.4 0 2.6.5 3.6 1.4l2.7-2.7C20.6 8.3 18.5 7.4 16 7.4c-3.4 0-6.3 1.9-7.8 4.8l3.2 2.5c.8-2.1 2.5-3.5 4.6-3.5z"/><path fill="#4285f4" d="M24.4 16.2c0-.6-.1-1.3-.2-1.9H16v3.7h4.7c-.2 1.1-.9 2-1.8 2.6l2.9 2.3c1.7-1.6 2.6-3.9 2.6-6.7z"/><path fill="#fbbc05" d="M11.4 17.5c-.2-.5-.3-1-.3-1.5s.1-1 .3-1.5l-3.2-2.5c-.6 1.2-1 2.6-1 4s.4 2.8 1 4l3.2-2.5z"/><path fill="#34a853" d="M16 24.6c2.4 0 4.4-.8 5.9-2.1l-2.9-2.3c-.8.5-1.8.9-3 .9-2.1 0-3.8-1.4-4.6-3.4l-3.2 2.5c1.5 2.9 4.4 4.4 7.8 4.4z"/>',
  },
  AMZN: {
    bg: '#161a20',
    svg: '<text x="16" y="17.5" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="13" fill="#ffffff">a</text><path d="M8.5 21.5c4.5 2.8 10.5 2.8 14.8-.3" fill="none" stroke="#ff9900" stroke-width="2.2" stroke-linecap="round"/><path d="M21.2 19.8l2.8.8-.8 2.7" fill="none" stroke="#ff9900" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  META: {
    bg: '#0866ff',
    svg: '<path fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" d="M8.5 18.8c0-4.2 2.3-7.3 4.6-7.3 2 0 3.2 2.1 4.4 4.4 1.2 2.3 2.3 4.4 4.3 4.4 2 0 3.7-2.2 3.7-5.1 0-2.9-1.6-4.7-3.6-4.7-2.1 0-3.5 1.8-4.9 4.4-1.4 2.5-2.6 4.9-4.7 4.9-2.2 0-3.8-1.5-3.8-4z"/>',
  },
  TSLA: {
    bg: '#cc0000',
    svg: '<path fill="#ffffff" d="M7 10.5c5.8-1.4 12.2-1.4 18 0l-1.2 2c-3.8-.8-7-.8-7.8-.2-.8-.6-4-.6-7.8.2L7 10.5zm9 3l2.6 1.5L16 25l-2.6-10 2.6-1.5z"/>',
  },
  NFLX: {
    bg: '#141414',
    svg: '<path fill="#b20710" d="M10.5 7h3.2v18h-3.2zM18.3 7h3.2v18h-3.2z"/><path fill="#e50914" d="M10.5 7h3.3l7.7 18h-3.3z"/>',
  },
  AMD: {
    bg: '#18181b',
    svg: '<path fill="#ffffff" d="M9 9h14v14l-4.2-4.2V13.2H13.2L9 9zm0 14l4.5-4.5v-4.2L9 18.8V23zm4.5 0h4.2l-4.2-4.2V23z"/>',
  },
  TSM: {
    bg: '#b91c1c',
    svg: '<circle cx="16" cy="16" r="9.5" fill="none" stroke="#ffffff" stroke-width="1.8"/><text x="16" y="19.5" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="8.5" fill="#ffffff">tsmc</text>',
  },
  AVGO: {
    bg: '#cc092f',
    svg: '<path fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" d="M7 19c2.5 0 3.2-8 5.2-8s2.6 10 4.6 10 2.7-9 4.7-9 2 7 3.5 7"/>',
  },
  PLTR: {
    bg: '#111318',
    svg: '<circle cx="16" cy="13.5" r="5.3" fill="none" stroke="#ffffff" stroke-width="2.2"/><path d="M9.5 23.2l6.5-3 6.5 3" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  RKLB: {
    bg: '#ffffff',
    svg: '<path fill="#e11d2a" d="M5 16.5c4.5-.9 9.5-1.2 13.5-.3-4 1.1-9 1-13.5.3z"/><path fill="#111111" d="M16.2 10.5h7.2c2.2 0 3.4 1.1 3.4 2.9 0 1.6-.9 2.7-2.4 3l2.6 5.1h-3.1l-2.3-4.6h-2.5v-2.1h3.8c.9 0 1.3-.4 1.3-1.1 0-.7-.4-1.1-1.3-1.1h-4.7l-2-2.1zm-.8 11l2-3.2 2 3.2h-4z"/>',
  },
  CFLT: {
    bg: '#16325c',
    svg: '<circle cx="16" cy="16" r="9.2" fill="none" stroke="#ffffff" stroke-width="1.8"/><path stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" d="M16 9v14M9 16h14M11.2 11.2l4.8 4.8 4.8 4.8M11.5 13.5l4.5 2.5 4.5 2.5"/>',
  },
  SOFI: {
    bg: '#ffffff',
    svg: '<circle cx="10.2" cy="10.2" r="2.7" fill="#00a2c7"/><circle cx="16" cy="10.2" r="2.7" fill="#00a2c7"/><circle cx="21.8" cy="10.2" r="2.2" fill="none" stroke="#00a2c7" stroke-width="1.4"/><circle cx="10.2" cy="16" r="2.7" fill="#00a2c7"/><circle cx="16" cy="16" r="2.2" fill="none" stroke="#00a2c7" stroke-width="1.4"/><circle cx="21.8" cy="16" r="2.7" fill="#00a2c7"/><circle cx="10.2" cy="21.8" r="2.2" fill="none" stroke="#00a2c7" stroke-width="1.4"/><circle cx="16" cy="21.8" r="2.7" fill="#00a2c7"/><circle cx="21.8" cy="21.8" r="2.7" fill="#00a2c7"/>',
  },
  COIN: {
    bg: '#0052ff',
    svg: '<path fill="#ffffff" d="M16 7.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 8.1-6h-4.5a4.2 4.2 0 1 1 0-5h4.5a8.5 8.5 0 0 0-8.1-6z"/>',
  },
  CRWD: { bg: '#e01e26', text: 'CW' },
  ORCL: {
    bg: '#c74634',
    svg: '<rect x="7" y="11.5" width="18" height="9" rx="4.5" fill="none" stroke="#ffffff" stroke-width="2.6"/>',
  },
  INTC: { bg: '#0068b5', text: 'IN' },
  ARM: { bg: '#0091bd', text: 'arm' },
  MU: { bg: '#0a5ca8', text: 'MU' },
  SMCI: { bg: '#15803d', text: 'SM' },
  UBER: { bg: '#09090b', text: 'Ub' },
  SPOT: {
    bg: '#1db954',
    svg: '<path fill="none" stroke="#111111" stroke-width="2.1" stroke-linecap="round" d="M9 12.8c4.6-1.3 10.2-1 14 .9M10 16.8c3.8-1 8.4-.7 11.7.8M11 20.6c3-.7 6.7-.5 9.4.7"/>',
  },
  SHOP: { bg: '#5e8e3e', text: 'S' },
  AI: { bg: '#18181b', text: 'C3' },
  HOOD: { bg: '#00c805', text: 'RH' },
  HIMS: { bg: '#3f2e21', text: 'hims' },
  ASTS: { bg: '#0f172a', text: 'AST' },
  APP: { bg: '#0ea5e9', text: 'APP' },
  RDDT: { bg: '#ff4500', text: 'r/' },
  MSTR: { bg: '#d9232e', text: '₿' },
  IBIT: { bg: '#18181b', text: '₿' },

  // Finance & Consumer Classics
  V: { bg: '#1a1f71', text: 'V' },
  MA: {
    bg: '#18181b',
    svg: '<circle cx="12.5" cy="16" r="6.5" fill="#eb001b"/><circle cx="19.5" cy="16" r="6.5" fill="#f79e1b" opacity="0.9"/>',
  },
  JPM: { bg: '#114a8b', text: 'JPM' },
  'BRK.B': { bg: '#1e3a5f', text: 'BRK' },
  KO: { bg: '#e61d2b', text: 'KO' },
  MCD: {
    bg: '#da291c',
    svg: '<path fill="none" stroke="#ffc72c" stroke-width="2.6" stroke-linecap="round" d="M8.5 22.5c0-8.5 2-12.5 3.8-12.5s3.7 4 3.7 10.5c0-6.5 1.9-10.5 3.7-10.5s3.8 4 3.8 12.5"/>',
  },
  SBUX: { bg: '#00704a', text: '★' },
  NKE: {
    bg: '#18181b',
    svg: '<path fill="#ffffff" d="M8.2 19.2c-1.1-1.3-.3-4.2 1.8-6.4-.8 2.2-.8 3.9.4 4.5 1 .5 2.7.2 5-.4l9.1-2.6-11.9 5.3c-2 .9-3.5.7-4.4-.4z"/>',
  },
  DIS: { bg: '#113ccf', text: 'D' },
  COST: { bg: '#e31837', text: 'C' },
  WMT: { bg: '#0071ce', text: '✳' },
  O: {
    bg: '#0f3d5e',
    svg: '<circle cx="16" cy="16" r="7.2" fill="none" stroke="#ffffff" stroke-width="3"/>',
  },
  JNJ: { bg: '#d51900', text: 'J&J' },
  LLY: { bg: '#d52b1e', text: 'LLY' },
  UNH: { bg: '#002677', text: 'UNH' },

  // Major US ETFs & Commodities
  VOO: {
    bg: '#96151d',
    svg: '<path fill="#ffffff" d="M8.5 9.5h3.4l4.1 10.2 4.1-10.2h3.4l-6 14h-3z"/>',
  },
  VTI: {
    bg: '#96151d',
    svg: '<path fill="#ffffff" d="M8.5 9.5h3.4l4.1 10.2 4.1-10.2h3.4l-6 14h-3z"/>',
  },
  VT: {
    bg: '#96151d',
    svg: '<path fill="#ffffff" d="M8.5 9.5h3.4l4.1 10.2 4.1-10.2h3.4l-6 14h-3z"/>',
  },
  VGT: {
    bg: '#96151d',
    svg: '<path fill="#ffffff" d="M8.5 9.5h3.4l4.1 10.2 4.1-10.2h3.4l-6 14h-3z"/>',
  },
  VXUS: {
    bg: '#96151d',
    svg: '<path fill="#ffffff" d="M8.5 9.5h3.4l4.1 10.2 4.1-10.2h3.4l-6 14h-3z"/>',
  },
  SCHD: { bg: '#00a0df', text: 'SC' },
  QQQ: {
    bg: '#0033a0',
    svg: '<circle cx="15.5" cy="15.2" r="6.5" fill="none" stroke="#ffffff" stroke-width="2.6"/><path d="M19.5 19.5l4 3.8" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>',
  },
  QQQM: {
    bg: '#0033a0',
    svg: '<circle cx="15.5" cy="15.2" r="6.5" fill="none" stroke="#ffffff" stroke-width="2.6"/><path d="M19.5 19.5l4 3.8" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>',
  },
  SPY: { bg: '#1d4ed8', text: 'SPY' },
  XLK: { bg: '#0f766e', text: 'XLK' },
  GLD: {
    bg: '#854d0e',
    svg: '<polygon points="9,21 12,12 20,12 23,21" fill="#facc15"/><polygon points="12,12 20,12 18.5,15.5 13.5,15.5" fill="#fef08a"/>',
  },
  SLV: {
    bg: '#475569',
    svg: '<polygon points="9,21 12,12 20,12 23,21" fill="#e2e8f0"/><polygon points="12,12 20,12 18.5,15.5 13.5,15.5" fill="#ffffff"/>',
  },
  SGOV: {
    bg: '#1e293b',
    svg: '<path fill="#38bdf8" d="M16 7l8.5 4.2v2H7.5v-2L16 7z"/><path fill="#ffffff" d="M9.5 15h2.2v6H9.5zm5.4 0h2.2v6h-2.2zm5.4 0h2.2v6h-2.2zM7.5 22.5h17V24.5h-17z"/>',
  },
  IVV: { bg: '#111827', text: 'iS' },
  SOXX: { bg: '#111827', text: 'SOX' },
  TLT: { bg: '#1e293b', text: 'TLT' },
  JEPI: { bg: '#1e3a8a', text: 'JP' },
  JEPQ: { bg: '#1e3a8a', text: 'JQ' },
  ARKK: { bg: '#4c1d95', text: 'ARK' },
  NVDG: { bg: '#4d7c0f', text: '2N' },
  NVDQ: { bg: '#991b1b', text: '-2N' },
  TSLL: { bg: '#991b1b', text: '2T' },
  SOXL: { bg: '#0369a1', text: '3S' },

  // Top Thai SET Stocks
  PTT: { bg: '#0284c7', text: 'PTT' },
  ADVANC: { bg: '#65a30d', text: 'AIS' },
  AOT: { bg: '#1d4ed8', text: 'AOT' },
  BDMS: { bg: '#0369a1', text: 'BD' },
  CPALL: { bg: '#15803d', text: 'CP' },
  DELTA: { bg: '#0284c7', text: 'Δ' },
  KBANK: { bg: '#15803d', text: 'K' },
  SCB: { bg: '#6b21a8', text: 'SCB' },
  GULF: { bg: '#0284c7', text: 'GF' },

  // Special Aggregates
  [OPTIONS_BUCKET]: {
    bg: '#b45309',
    svg: '<path fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M8 21l5-5 4 3 7-8"/><path fill="none" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M19.5 11H24v4.5"/>',
  },
};

const FALLBACK_BG = ['#0f766e', '#1d4ed8', '#6d28d9', '#b45309', '#be123c', '#0369a1', '#3f6212', '#4338ca'];

function hashBg(sym: string): string {
  let h = 0;
  for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) >>> 0;
  return FALLBACK_BG[h % FALLBACK_BG.length]!;
}

/** Tickers that should ALWAYS keep our clean vector emblem instead of fetching an external PNG (aggregates/wordmarks). */
const SKIP_REMOTE = new Set<string>([OPTIONS_BUCKET, 'OTHER', 'OTHERS', 'อื่นๆ', 'VOO', 'VTI', 'VT', 'VGT', 'VXUS']);

const svgCache = new Map<string, string>();
const realCache = new Map<string, string>();
const inflight = new Set<string>();
const failed = new Set<string>();

// Tiny external store so React <TickerLogo /> and ECharts charts re-render smoothly when real HD logos arrive
let logoVersion = 0;
const listeners = new Set<() => void>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleNotify() {
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    logoVersion += 1;
    for (const l of listeners) l();
  }, 55);
}

function subscribeLogos(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getLogoSnapshot(): number {
  return logoVersion;
}

/** Reactive version counter that increments when real HD stock logos finish compositing. */
export function useLogoVersion(): number {
  return useSyncExternalStore(subscribeLogos, getLogoSnapshot, getLogoSnapshot);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Composites an external PNG onto a razor-sharp 128×128 rounded badge with automatic dark/light background
 * contrast detection, plus Call/Put corner badge for OCC options.
 */
function compositeBadge(img: HTMLImageElement, optRight?: 'C' | 'P'): string | null {
  try {
    const size = 128;
    // Probe image transparency & luminance on a 32×32 scratch canvas
    const probe = document.createElement('canvas');
    probe.width = 32;
    probe.height = 32;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (!pctx) return null;
    pctx.drawImage(img, 0, 0, 32, 32);
    const { data } = pctx.getImageData(0, 0, 32, 32);

    // Check if the 4 corner pixels are opaque (full-bleed square tile like CFLT / META / NVDA)
    const cornerIdx = [0, 31 * 4, 31 * 32 * 4, (32 * 32 - 1) * 4];
    const opaqueCorners = cornerIdx.filter((i) => (data[i + 3] ?? 0) > 220).length;
    const isFullBleed = opaqueCorners >= 3;

    // Average luminance of opaque pixels to pick crisp white vs matte dark card background
    let lumSum = 0;
    let lumCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] ?? 0;
      if (a > 60) {
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
        lumCount++;
      }
    }
    if (lumCount === 0) return null;
    const avgLum = lumSum / lumCount;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    roundRectPath(ctx, 0, 0, size, size, 28);
    ctx.clip();

    if (isFullBleed) {
      ctx.drawImage(img, 0, 0, size, size);
    } else {
      // White-ink logos (e.g. AMZN) sit on matte dark carbon; dark/colored logos (RKLB, PLTR, SOFI, GOOG) sit on pure white
      ctx.fillStyle = avgLum > 195 ? '#161a20' : '#ffffff';
      ctx.fillRect(0, 0, size, size);

      const pad = 16;
      const avail = size - pad * 2;
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const dw = aspect >= 1 ? avail : avail * aspect;
      const dh = aspect >= 1 ? avail / aspect : avail;
      ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
    }
    ctx.restore();

    // Subtle 2px inner hairline so white badges feel crisp on both light and dark surfaces
    ctx.save();
    roundRectPath(ctx, 1, 1, size - 2, size - 2, 27);
    ctx.strokeStyle = 'rgba(128,128,128,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Crisp Call (emerald) / Put (rose) corner pill for OCC option contracts
    if (optRight) {
      ctx.save();
      roundRectPath(ctx, 74, 74, 50, 50, 16);
      ctx.fillStyle = optRight === 'C' ? '#10b981' : '#f43f5e';
      ctx.fill();
      ctx.strokeStyle = '#0b0f0e';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 32px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(optRight, 99, 101);
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function triggerRemoteLogo(clean: string) {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  if (navigator.webdriver === undefined && typeof document === 'undefined') return;
  // Skip in jsdom unit tests (canvas getContext returns null or throws)
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;
  if (realCache.has(clean) || inflight.has(clean) || failed.has(clean)) return;

  const opt = parseOptionSymbol(clean);
  const lookupKey = (opt ? opt.underlying : clean).replace(/\.BK$/i, '');
  if (!lookupKey || SKIP_REMOTE.has(lookupKey) || !/^[A-Z0-9.-]{1,10}$/.test(lookupKey)) {
    failed.add(clean);
    return;
  }

  inflight.add(clean);
  const sources = [
    `https://images.financialmodelingprep.com/symbol/${encodeURIComponent(lookupKey)}.png`,
    `https://raw.githubusercontent.com/nvstly/icons/main/ticker_icons/${encodeURIComponent(lookupKey)}.png`,
  ];

  const tryAt = (idx: number) => {
    const url = sources[idx];
    if (!url) {
      inflight.delete(clean);
      failed.add(clean);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth < 12 || img.naturalHeight < 12) {
        tryAt(idx + 1);
        return;
      }
      const dataUri = compositeBadge(img, opt?.right);
      if (dataUri) {
        inflight.delete(clean);
        realCache.set(clean, dataUri);
        scheduleNotify();
      } else {
        tryAt(idx + 1);
      }
    };
    img.onerror = () => tryAt(idx + 1);
    img.src = url;
  };
  tryAt(0);
}

/** Builds a razor-sharp 128×128 vector SVG fallback data URI (never blurry even offline). */
function getFallbackSvgUri(clean: string): string {
  const hit = svgCache.get(clean);
  if (hit) return hit;

  const opt = parseOptionSymbol(clean);
  const lookupKey = opt ? opt.underlying : clean;
  const spec = BRANDS[lookupKey];
  const bg = spec?.bg ?? hashBg(lookupKey);
  const fg = spec?.fg ?? '#ffffff';

  let inner = spec?.svg;
  if (!inner) {
    // Crisp 1–3 character emblem so text stays large and razor-sharp even at 16–20px
    const raw = (spec?.text ?? lookupKey.replace(/\..*$/, '')).trim();
    const label = raw.length <= 3 ? raw : raw.slice(0, 2);
    const fs = label.length <= 1 ? 16 : label.length === 2 ? 13 : 10.5;
    inner = `<text x="16" y="${16 + fs * 0.36}" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="${fs}" fill="${fg}">${label}</text>`;
  }

  const optBadge = opt
    ? `<rect x="19" y="19" width="12" height="12" rx="4" fill="${opt.right === 'C' ? '#10b981' : '#f43f5e'}" stroke="#09090b" stroke-width="1.2"/><text x="25" y="28" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="8.5" fill="#ffffff">${opt.right}</text>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${bg}"/>${inner}${optBadge}</svg>`;
  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  svgCache.set(clean, uri);
  return uri;
}

/**
 * Returns the sharpest available logo data URI (real composited 128×128 official PNG once loaded,
 * or crisp 128×128 vector SVG immediately on frame 1 while preloading the real logo in background).
 */
export function getTickerLogoUri(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  const real = realCache.get(clean);
  if (real) return real;
  triggerRemoteLogo(clean);
  return getFallbackSvgUri(clean);
}

/**
 * Builds an ECharts `axisLabel` config that renders crisp 18×18 ticker logos directly beside ticker labels on
 * horizontal bar charts (`yAxis: { type: 'category', data: symbols }`).
 */
export function tickerYAxisLabel(symbols: readonly string[], fgColor: string, hidden = false) {
  const rich: Record<string, Record<string, unknown>> = {
    txt: {
      color: hidden ? 'transparent' : fgColor,
      fontSize: 12,
      fontWeight: 600,
      padding: [0, 0, 0, 6],
      verticalAlign: 'middle',
    },
  };
  const keyMap = new Map<string, string>();
  symbols.forEach((sym, i) => {
    const k = `i${i}`;
    keyMap.set(sym, k);
    rich[k] = hidden
      ? { height: 18, width: 18, align: 'center', verticalAlign: 'middle' }
      : {
          height: 18,
          width: 18,
          align: 'center',
          verticalAlign: 'middle',
          backgroundColor: { image: getTickerLogoUri(sym) },
        };
  });
  return {
    interval: 0,
    rich,
    formatter: (value: string) => {
      const k = keyMap.get(value);
      const lbl = formatOptionLabel(value, true);
      return k ? `{${k}|}{txt|${lbl}}` : lbl;
    },
  };
}

/** Inline 18px HD logo + formatted label HTML snippet for ECharts tooltips. */
export function tickerTooltipTitle(symbol: string): string {
  const uri = getTickerLogoUri(symbol);
  const lbl = formatOptionLabel(symbol, false);
  return `<span style="display:inline-flex;align-items:center;gap:6px;vertical-align:middle"><img src="${uri}" width="18" height="18" style="border-radius:4px;display:inline-block" /><strong>${lbl}</strong></span>`;
}

/**
 * Builds an ECharts `legend` config that renders a crisp 16×16 real stock logo alongside every ticker entry
 * (while keeping a clean 8px series-color dot and leaving non-ticker entries like "อื่นๆ" / "ยอดสะสม" logo-free).
 */
export function tickerLegend(
  tickerSymbols: readonly string[],
  fgColor: string,
  aliasMap?: Readonly<Record<string, string>>,
) {
  const rich: Record<string, Record<string, unknown>> = {
    txt: { color: fgColor, fontSize: 11, fontWeight: 600, padding: [0, 0, 0, 4], verticalAlign: 'middle' },
    plain: { color: fgColor, fontSize: 11, fontWeight: 500, verticalAlign: 'middle' },
  };
  const keyMap = new Map<string, string>();
  const allEntries: [string, string][] = [
    ...tickerSymbols.map((s): [string, string] => [s, s]),
    ...Object.entries(aliasMap ?? {}),
  ];
  allEntries.forEach(([displayName, symbol], i) => {
    const k = `l${i}`;
    keyMap.set(displayName, k);
    rich[k] = {
      height: 16,
      width: 16,
      align: 'center',
      verticalAlign: 'middle',
      backgroundColor: { image: getTickerLogoUri(symbol) },
    };
  });
  return {
    type: 'scroll' as const,
    top: 0,
    icon: 'circle',
    itemWidth: 8,
    itemHeight: 8,
    itemGap: 14,
    textStyle: { color: fgColor, rich },
    formatter: (name: string) => {
      const k = keyMap.get(name);
      return k ? `{${k}|}{txt|${aliasMap?.[name] ? name : formatOptionLabel(name, true)}}` : `{plain|${name}}`;
    },
  };
}

/**
 * Builds an ECharts `xAxis.axisLabel` config that stacks a crisp 18×18 stock logo above each ticker label
 * on vertical column charts (e.g. Cost vs Value, Rebalance Comparison).
 */
export function tickerXAxisLabel(symbols: readonly string[], fgColor: string) {
  const rich: Record<string, Record<string, unknown>> = {
    txt: { color: fgColor, fontSize: 11, fontWeight: 600, padding: [4, 0, 0, 0], align: 'center' },
  };
  const keyMap = new Map<string, string>();
  symbols.forEach((sym, i) => {
    const k = `x${i}`;
    keyMap.set(sym, k);
    rich[k] = {
      height: 18,
      width: 18,
      align: 'center',
      backgroundColor: { image: getTickerLogoUri(sym) },
    };
  });
  return {
    interval: 0,
    rich,
    formatter: (value: string) => {
      const k = keyMap.get(value);
      const lbl = formatOptionLabel(value, true);
      return k ? `{${k}|}\n{txt|${lbl}}` : lbl;
    },
  };
}

/** Crisp two-column HTML row with optional 16px stock logo for ECharts axis tooltips. */
export function tickerTooltipRow(
  marker: string,
  name: string,
  valueText: string,
  isTicker: boolean,
  logoSymbol?: string,
): string {
  const sym = logoSymbol ?? (isTicker ? name : '');
  const icon = sym
    ? `<img src="${getTickerLogoUri(sym)}" width="16" height="16" style="border-radius:4px;display:inline-block;flex-shrink:0" />`
    : '';
  const lbl = isTicker && !logoSymbol ? formatOptionLabel(name, true) : name;
  return `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:3px"><span style="display:inline-flex;align-items:center;gap:5px">${marker}${icon}<span>${lbl}</span></span><strong style="font-variant-numeric:tabular-nums">${valueText}</strong></div>`;
}
