import { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, Flame, Layers, TrendingUp } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';

type CardStyle = 'emerald' | 'obsidian' | 'ocean' | 'gold' | 'forest' | 'graphite';
type AspectMode = 'landscape' | 'square' | 'portrait';

const CARD_THEMES: Record<
  CardStyle,
  { label: string; bgCss: string; bgHex: string; accent: string; text: string; muted: string; border: string; surface: string }
> = {
  emerald: {
    label: 'Matte Charcoal',
    bgCss: 'bg-[#141619] text-zinc-50 border-zinc-800',
    bgHex: '#141619',
    accent: '#10b981',
    text: '#f4f4f5',
    muted: '#a1a1aa',
    border: '#27272a',
    surface: '#1c1f24',
  },
  obsidian: {
    label: 'Editorial Paper',
    bgCss: 'bg-[#fafaf9] text-zinc-900 border-zinc-200',
    bgHex: '#fafaf9',
    accent: '#059669',
    text: '#18181b',
    muted: '#71717a',
    border: '#e4e4e7',
    surface: '#ffffff',
  },
  ocean: {
    label: 'Nordic Slate',
    bgCss: 'bg-[#151c26] text-slate-50 border-slate-800',
    bgHex: '#151c26',
    accent: '#38bdf8',
    text: '#f8fafc',
    muted: '#94a3b8',
    border: '#263244',
    surface: '#1c2633',
  },
  gold: {
    label: 'Warm Espresso',
    bgCss: 'bg-[#1a1714] text-stone-50 border-stone-800',
    bgHex: '#1a1714',
    accent: '#eab308',
    text: '#fafaf9',
    muted: '#a8a29e',
    border: '#2d2722',
    surface: '#231f1b',
  },
  forest: {
    label: 'Deep Pine',
    bgCss: 'bg-[#111916] text-emerald-50 border-emerald-950',
    bgHex: '#111916',
    accent: '#34d399',
    text: '#ecfdf5',
    muted: '#86a397',
    border: '#1f3029',
    surface: '#16221d',
  },
  graphite: {
    label: 'Pure Monochrome',
    bgCss: 'bg-[#0c0c0e] text-zinc-50 border-zinc-800',
    bgHex: '#0c0c0e',
    accent: '#e4e4e7',
    text: '#fafafa',
    muted: '#a1a1aa',
    border: '#27272a',
    surface: '#141418',
  },
};

export function RecapPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();

  const [style, setStyle] = useState<CardStyle>('emerald');
  const [aspect, setAspect] = useState<AspectMode>('landscape');
  const [hideAmounts, setHideAmounts] = useState(true);
  const [showTop5, setShowTop5] = useState(true);
  const [showStats, setShowStats] = useState(true);
  const [title, setTitle] = useState('My Investment Portfolio');
  const [tagline, setTagline] = useState('Long-term DCA · Compounding');

  const summary = useMemo(() => {
    const totalGainTHB = data.totalValueTHB - data.totalCostTHB + data.totalRealizedTHB + data.totalDividendsTHB;
    const returnPct = data.totalCostTHB > 0 ? (totalGainTHB / data.totalCostTHB) * 100 : 0;
    const top5 = data.positions.slice(0, 5);
    return { totalGainTHB, returnPct, top5 };
  }, [data]);

  const activeTheme = CARD_THEMES[style];

  /** Renders a crisp 2x PNG locally on HTML5 Canvas matching the selected aspect ratio. */
  const downloadPng = () => {
    const dims: Record<AspectMode, [number, number]> = {
      landscape: [1200, 680],
      square: [1080, 1080],
      portrait: [1080, 1350],
    };
    const [W, H] = dims[aspect];
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = activeTheme.bgHex;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = activeTheme.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    const pad = 68;
    const stacked = aspect !== 'landscape';

    // Brand + Title
    ctx.fillStyle = activeTheme.accent;
    ctx.font = '700 20px "Nunito", "Mitr", sans-serif';
    ctx.fillText('JAMESFOLIO · PORTFOLIO RECAP', pad, 92);

    ctx.fillStyle = activeTheme.text;
    ctx.font = '800 44px "Nunito", "Mitr", sans-serif';
    ctx.fillText(title || 'My Portfolio', pad, 150);

    if (tagline.trim()) {
      ctx.fillStyle = activeTheme.muted;
      ctx.font = '500 22px "Nunito", "Mitr", sans-serif';
      ctx.fillText(tagline.trim(), pad, 188);
    }

    // Hero Return %
    const heroY = stacked ? 310 : 285;
    const sign = summary.returnPct >= 0 ? '+' : '';
    ctx.fillStyle = summary.returnPct >= 0 ? '#34d399' : '#fb7185';
    ctx.font = `800 ${stacked ? 96 : 84}px "Nunito", "Mitr", sans-serif`;
    ctx.fillText(`${sign}${summary.returnPct.toFixed(1)}%`, pad, heroY);

    ctx.fillStyle = activeTheme.muted;
    ctx.font = '500 22px "Nunito", "Mitr", sans-serif';
    ctx.fillText(
      hideAmounts
        ? th
          ? 'ผลตอบแทนรวมทั้งหมด (โหมดซ่อนจำนวนเงิน)'
          : 'Total Portfolio Return (Amounts Hidden)'
        : `${th ? 'มูลค่าพอร์ต' : 'Portfolio Value'}: ฿${Math.round(data.totalValueTHB).toLocaleString()}`,
      pad,
      heroY + 46,
    );

    // Stats Strip
    if (showStats) {
      const sy = stacked ? 440 : 415;
      const stats = [
        { k: th ? 'หุ้นในพอร์ต' : 'Holdings', v: `${data.positions.length}` },
        { k: th ? 'จำนวนรายการ' : 'Trades', v: `${data.tradeCount}` },
        { k: th ? 'DCA ต่อเนื่อง' : 'DCA Streak', v: `${data.dcaStreakMonths} ${th ? 'เดือน' : 'mo'}` },
      ];
      const gap = stacked ? 290 : 195;
      stats.forEach((st, i) => {
        const x = pad + i * gap;
        ctx.fillStyle = activeTheme.muted;
        ctx.font = '500 18px "Nunito", "Mitr", sans-serif';
        ctx.fillText(st.k, x, sy);
        ctx.fillStyle = activeTheme.text;
        ctx.font = '700 32px "Nunito", "Mitr", sans-serif';
        ctx.fillText(st.v, x, sy + 40);
      });
    }

    // Top 5 Allocation
    if (showTop5) {
      const rx = stacked ? pad : 690;
      const ryStart = stacked ? 575 : 196;
      const barW = stacked ? W - pad * 2 : W - rx - pad;
      const rowStep = stacked ? 82 : 68;

      ctx.fillStyle = activeTheme.muted;
      ctx.font = '700 19px "Nunito", "Mitr", sans-serif';
      ctx.fillText(th ? 'TOP 5 สัดส่วนพอร์ต' : 'TOP 5 ALLOCATION', rx, ryStart);

      summary.top5.forEach((p, idx) => {
        const y = ryStart + 52 + idx * rowStep;
        ctx.fillStyle = activeTheme.text;
        ctx.font = '700 24px "Nunito", "Mitr", sans-serif';
        ctx.fillText(p.symbol, rx, y);

        ctx.fillStyle = activeTheme.accent;
        ctx.font = '700 22px "Nunito", "Mitr", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${p.weight.toFixed(1)}%`, rx + barW, y);
        ctx.textAlign = 'left';

        ctx.fillStyle = activeTheme.border;
        ctx.fillRect(rx, y + 14, barW, 10);
        ctx.fillStyle = activeTheme.accent;
        ctx.fillRect(rx, y + 14, Math.max(8, (Math.min(100, p.weight) / 100) * barW), 10);
      });
    }

    // Footer
    ctx.fillStyle = activeTheme.muted;
    ctx.font = '400 18px "Nunito", "Mitr", sans-serif';
    ctx.fillText(new Date().toLocaleDateString(locale), pad, H - 56);
    ctx.textAlign = 'right';
    ctx.fillText('100% Local-Only · Jamesfolio', W - pad, H - 56);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `jamesfolio-recap-${aspect}-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    toast.success(th ? `ดาวน์โหลดภาพ ${W}×${H} PNG แล้ว!` : `Downloaded ${W}×${H} PNG!`);
  };

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'สตูดิโอการ์ดแชร์พอร์ต (Recap Studio)' : 'Portfolio Recap Card Studio'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'ปรับแต่งขนาด 16:9 / 1:1 / 4:5 ธีม 6 โทน และเลือกเปิด-ปิดองค์ประกอบต่าง ๆ เพื่อดาวน์โหลดภาพ 2x PNG ในเครื่อง 100%'
              : 'Customize aspect ratio, matte editorial themes, and privacy toggles — rendered locally as crisp 2x PNG.'}
          </p>
        </div>
        <Button onClick={downloadPng} className="gap-2 rounded-full px-5">
          <Download className="size-4" aria-hidden />
          {th ? 'ดาวน์โหลดภาพ PNG' : 'Download PNG'}
        </Button>
      </div>

      {/* Studio Controls */}
      <MotionCard delay={0.04} className="space-y-4 p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">{th ? 'ชื่อหัวข้อบนการ์ด' : 'Card Title'}</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={32}
              className="h-10 rounded-xl border bg-background px-3 text-sm font-medium"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">{th ? 'คำโปรยรอง (Tagline)' : 'Subtitle / Tagline'}</span>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              maxLength={40}
              className="h-10 rounded-xl border bg-background px-3 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">{th ? 'สัดส่วนภาพส่งออก' : 'Export Ratio'}</span>
            <SegmentedControl
              size="sm"
              value={aspect}
              onChange={setAspect}
              options={[
                { value: 'landscape', label: '16:9' },
                { value: 'square', label: '1:1' },
                { value: 'portrait', label: '4:5 IG' },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(CARD_THEMES) as CardStyle[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setStyle(k)}
                className={cn(
                  'inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium transition-all',
                  style === k ? 'border-primary bg-primary/15 text-primary' : 'border-border/80 hover:bg-muted',
                )}
              >
                <span
                  className="size-3 rounded-full border border-white/20"
                  style={{ backgroundColor: CARD_THEMES[k].bgHex }}
                />
                {CARD_THEMES[k].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHideAmounts((v) => !v)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition',
                hideAmounts ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border/80 text-muted-foreground',
              )}
            >
              {hideAmounts ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              {hideAmounts ? (th ? 'ซ่อนยอดเงิน' : 'Hide ฿') : th ? 'โชว์ยอดเงิน' : 'Show ฿'}
            </button>
            <button
              type="button"
              onClick={() => setShowTop5((v) => !v)}
              className={cn(
                'h-8 rounded-full border px-3 text-xs font-medium transition',
                showTop5 ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border/80 text-muted-foreground',
              )}
            >
              Top 5
            </button>
            <button
              type="button"
              onClick={() => setShowStats((v) => !v)}
              className={cn(
                'h-8 rounded-full border px-3 text-xs font-medium transition',
                showStats ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border/80 text-muted-foreground',
              )}
            >
              {th ? 'สถิติพอร์ต' : 'Stats'}
            </button>
          </div>
        </div>
      </MotionCard>

      {/* Live Preview Card */}
      <div
        className={cn(
          'relative mx-auto overflow-hidden rounded-3xl border p-7 shadow-sm transition-all sm:p-10',
          aspect === 'landscape' ? 'max-w-4xl' : aspect === 'square' ? 'max-w-xl' : 'max-w-md',
          activeTheme.bgCss,
        )}
      >
        <div
          className={cn(
            'relative grid gap-8',
            aspect === 'landscape' && showTop5 ? 'md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]' : 'grid-cols-1',
          )}
        >
          <div className="flex flex-col justify-between space-y-6">
            <div>
              <p className="text-xs font-bold tracking-widest uppercase" style={{ color: activeTheme.accent }}>
                JAMESFOLIO · PORTFOLIO RECAP
              </p>
              <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">{title || 'My Portfolio'}</h2>
              {tagline.trim() && (
                <p className="mt-1 text-xs" style={{ color: activeTheme.muted }}>
                  {tagline}
                </p>
              )}
            </div>

            <div>
              <p
                className={cn(
                  'num text-5xl font-extrabold tracking-tight sm:text-6xl',
                  summary.returnPct >= 0 ? 'text-emerald-500' : 'text-rose-500',
                )}
                data-unmasked
              >
                {summary.returnPct >= 0 ? '+' : ''}
                {summary.returnPct.toFixed(1)}%
              </p>
              <p className="mt-1 text-sm" style={{ color: activeTheme.muted }}>
                {hideAmounts
                  ? th
                    ? 'ผลตอบแทนรวมทั้งหมด (โหมดซ่อนยอดเงิน)'
                    : 'Total Portfolio Return (Amounts Hidden)'
                  : `${th ? 'มูลค่าพอร์ตปัจจุบัน' : 'Portfolio Value'}: ฿${Math.round(data.totalValueTHB).toLocaleString(locale)}`}
              </p>
            </div>

            {showStats && (
              <div className="grid grid-cols-3 gap-4 border-t pt-5" style={{ borderColor: activeTheme.border }}>
                <div>
                  <p className="flex items-center gap-1 text-xs" style={{ color: activeTheme.muted }}>
                    <Layers className="size-3.5" aria-hidden />
                    {th ? 'หุ้นในพอร์ต' : 'Holdings'}
                  </p>
                  <p className="num mt-0.5 text-xl font-bold" data-unmasked>
                    {data.positions.length}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-xs" style={{ color: activeTheme.muted }}>
                    <TrendingUp className="size-3.5" aria-hidden />
                    {th ? 'รายการทั้งหมด' : 'Trades'}
                  </p>
                  <p className="num mt-0.5 text-xl font-bold" data-unmasked>
                    {data.tradeCount}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-xs" style={{ color: activeTheme.muted }}>
                    <Flame className="size-3.5" aria-hidden />
                    {th ? 'DCA ต่อเนื่อง' : 'DCA Streak'}
                  </p>
                  <p className="num mt-0.5 text-xl font-bold" data-unmasked>
                    {data.dcaStreakMonths} {th ? 'ด.' : 'mo'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {showTop5 && (
            <div
              className="flex flex-col justify-center space-y-3 rounded-2xl border p-5"
              style={{ backgroundColor: activeTheme.surface, borderColor: activeTheme.border }}
            >
              <p className="text-xs font-bold tracking-wider uppercase" style={{ color: activeTheme.muted }}>
                {th ? 'TOP 5 สัดส่วนพอร์ต' : 'TOP 5 ALLOCATION'}
              </p>
              <div className="space-y-3">
                {summary.top5.map((p) => (
                  <div key={p.symbol} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <button
                        type="button"
                        onClick={() => openTickerDrawer(p.symbol)}
                        className="inline-flex items-center gap-2 font-bold hover:underline"
                        style={{ color: activeTheme.text }}
                      >
                        <TickerLogo symbol={p.symbol} size="xs" />
                        {formatOptionLabel(p.symbol, true)}
                      </button>
                      <span className="num font-semibold" style={{ color: activeTheme.accent }} data-unmasked>
                        {p.weight.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: activeTheme.border }}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, p.weight)}%`, background: activeTheme.accent }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
