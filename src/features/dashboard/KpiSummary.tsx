import { useId, useMemo } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, ArrowUpRight, Flame, Layers, Receipt, ShoppingCart, type LucideIcon } from 'lucide-react';
import { currencySymbol, money, monthLabel, pct } from './fmt';
import { maskCount } from '@/lib/maskState';
import { AnimatedNumber } from '@/components/ui/animated-number';
import type { DashboardModel } from './model';
import { buildKpiSummary } from './kpiSummaryModel';
import { PriceNote } from './PriceSource';
import { DividendTile } from './DividendTile';
import { UnrealizedTile } from './UnrealizedTile';

type Locale = 'th' | 'en';

/** Every block of the summary is its own bento card: clean 1px border, matte surface, subtle hover elevation. */
const CARD = 'min-w-0 rounded-card border border-border/80 bg-card card-hover';

const tone = (v: number) => (v > 0 ? 'text-positive' : v < 0 ? 'text-negative' : '');
const toneBadge = (v: number) =>
  v > 0
    ? 'bg-positive/12 text-positive border border-positive/20'
    : v < 0
      ? 'bg-negative/12 text-negative border border-negative/20'
      : 'bg-muted text-muted-foreground border border-border/60';

/** "+฿1,234.00" / "−฿1,234.00": profit and loss are the only signed figures on the card. */
function signed(v: number, sym: string, locale: Locale): string {
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${sym}${money(Math.abs(v), locale)}`;
}

const signedPct = (v: number, locale: Locale) => `${v > 0 ? '+' : ''}${pct(v, locale, 1)}`;

const SPARK_W = 280;
const SPARK_H = 120;

/** Net invested over time as a smooth full-bleed area sparkline; shape only, safe when values are masked. */
function Sparkline({
  values,
  dates,
  locale,
  label,
}: {
  values: readonly number[];
  dates: readonly string[];
  locale: Locale;
  label: string;
}) {
  const gradId = useId();
  const geometry = useMemo(() => {
    if (values.length < 2) return null;
    const lo = Math.min(...values);
    const span = Math.max(...values) - lo || 1;
    const padTop = 10;
    const padBottom = 6;
    const padRight = 5;
    const pts = values.map((v, i) => [
      (i / (values.length - 1)) * (SPARK_W - padRight),
      SPARK_H - padBottom - ((v - lo) / span) * (SPARK_H - padTop - padBottom),
    ]);
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x!.toFixed(1)},${y!.toFixed(1)}`).join('');
    const last = pts[pts.length - 1]!;
    return {
      line,
      area: `${line}L${last[0]!.toFixed(1)},${SPARK_H}L0,${SPARK_H}Z`,
      endX: last[0]!,
      endY: last[1]!,
    };
  }, [values]);
  if (!geometry) return null;
  const firstYm = dates[0]?.slice(0, 7);
  const lastYm = dates.at(-1)?.slice(0, 7);
  return (
    <figure className="mt-4 flex flex-1 flex-col justify-end">
      <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{locale === 'th' ? 'เส้นทางเงินลงทุนสะสม' : 'Cumulative invested trend'}</span>
        {firstYm && lastYm && (
          <span className="num text-[10px]">
            {monthLabel(firstYm, locale)} – {monthLabel(lastYm, locale)}
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        preserveAspectRatio="none"
        className="h-28 w-full overflow-visible text-primary sm:h-32"
        role="img"
        aria-label={label}
        data-testid="kpi-spark"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1={SPARK_H * 0.35} x2={SPARK_W} y2={SPARK_H * 0.35} stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <line x1="0" y1={SPARK_H * 0.7} x2={SPARK_W} y2={SPARK_H * 0.7} stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <motion.path
          d={geometry.area}
          fill={`url(#${gradId})`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.65, delay: 0.15 }}
        />
        <motion.path
          d={geometry.line}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.circle
          cx={geometry.endX}
          cy={geometry.endY}
          r={3.2}
          fill="currentColor"
          initial={{ opacity: 0, scale: 0 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, delay: 0.7 }}
        />
      </svg>
    </figure>
  );
}

/** Minimal two-segment ratio bar (shape only — never leaks numbers when masked). */
function RatioBar({
  primaryPct,
  primaryClass,
  secondaryClass,
}: {
  primaryPct: number;
  primaryClass: string;
  secondaryClass: string;
}) {
  const clamped = Math.max(0, Math.min(100, primaryPct));
  return (
    <div className="mt-3.5 border-t border-border/50 pt-3">
      <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted/60" aria-hidden>
        {clamped > 0 && (
          <span className={`h-full rounded-full ${primaryClass}`} style={{ width: `${clamped}%` }} />
        )}
        {clamped < 100 && (
          <span className={`h-full rounded-full ${secondaryClass}`} style={{ width: `${100 - clamped}%` }} />
        )}
      </div>
    </div>
  );
}

interface TileProps {
  label: string;
  value: string;
  sub?: string | undefined;
  className?: string;
  testId: string;
  bar?: { primaryPct: number; primaryClass: string; secondaryClass: string } | null;
}

function Tile({ label, value, sub, className = '', testId, bar }: TileProps) {
  return (
    <div className={`${CARD} flex flex-col justify-between p-4 sm:p-5`}>
      <div>
        <dt className="truncate text-xs font-medium text-muted-foreground">{label}</dt>
        <dd className={`num mt-1 text-xl font-bold tracking-tight break-words sm:text-[22px] ${className}`} data-testid={testId}>
          {value}
        </dd>
        <dd className="num mt-1 text-xs break-words text-muted-foreground">{sub ?? '\u00A0'}</dd>
      </div>
      {bar && (
        <RatioBar
          primaryPct={bar.primaryPct}
          primaryClass={bar.primaryClass}
          secondaryClass={bar.secondaryClass}
        />
      )}
    </div>
  );
}

interface StatProps {
  icon: LucideIcon;
  label: string;
  value: string;
  sub?: string | undefined;
  testId: string;
  to?: string;
  spanFullOnMobile?: boolean;
}

function Stat({ icon: Icon, label, value, sub, testId, to, spanFullOnMobile }: StatProps) {
  const inner = (
    <div className={`${CARD} group flex h-full items-center gap-3.5 px-4 py-3.5`}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/55 text-muted-foreground transition-colors group-hover:border-primary/35 group-hover:text-primary">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1.5">
          <dt className="truncate text-xs font-medium text-muted-foreground">{label}</dt>
          {to && (
            <ArrowUpRight
              className="size-3.5 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
              aria-hidden
            />
          )}
        </div>
        <dd className="num mt-0.5 text-lg leading-tight font-bold tracking-tight" data-testid={testId}>
          {value}
        </dd>
        {sub && <dd className="num mt-0.5 truncate text-[11px] text-muted-foreground">{sub}</dd>}
      </div>
    </div>
  );
  const wrapClass = spanFullOnMobile ? 'col-span-2 sm:col-span-1 min-w-0' : 'min-w-0';
  return to ? (
    <Link to={to} className={`block focus-visible:outline-none ${wrapClass}`}>
      {inner}
    </Link>
  ) : (
    <div className={wrapClass}>{inner}</div>
  );
}

/**
 * Jamesfolio Asymmetric Bento Portfolio Summary:
 * - Upper Bento (3 cols on lg): Hero Value card spans 2 rows on the left with full-bleed area sparkline;
 *   middle & right stack compact Net Invested / Realized cards cleanly above rich Dividend / Unrealized cards
 *   so every card matches its content density with zero dead space.
 * - Lower Row: 5 balanced standalone Bento stat cards with matte icon wells.
 */
export function KpiStrip({ m, locale }: { m: DashboardModel; locale: Locale }) {
  const { t } = useTranslation();
  const k = m.kpis;
  const s = useMemo(
    () =>
      buildKpiSummary({
        currency: m.currency,
        kpis: k,
        bridge: m.bridge,
        pnl: m.pnl,
        identity: m.identity,
        concentration: m.concentration,
        fxBot: m.fx.bot,
        capital: m.capital,
      }),
    [m, k],
  );
  const sym = currencySymbol(m.currency);
  const other = currencySymbol(m.currency === 'THB' ? 'USD' : 'THB');
  const cash = (v: number) => `${sym}${money(v, locale)}`;

  const buySellBar =
    s.bought !== null && s.sold !== null && s.bought + s.sold > 0
      ? {
          primaryPct: (s.bought / (s.bought + s.sold)) * 100,
          primaryClass: 'bg-primary/80',
          secondaryClass: 'bg-muted-foreground/35',
        }
      : null;

  const winRateBar =
    s.winRate !== null
      ? {
          primaryPct: s.winRate * 100,
          primaryClass: 'bg-positive/80',
          secondaryClass: 'bg-negative/35',
        }
      : null;

  return (
    <section className="space-y-3" data-testid="kpi-strip" aria-label={t('dash.kpi.title')}>
      {/* 1. Asymmetric 3-Column Bento Grid (Hero spans 2 rows on left; compact top / rich bottom on middle & right) */}
      <motion.dl
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.18fr_1fr_1fr]"
      >
        {/* Hero Total Value Card — spans 2 rows on desktop */}
        <div
          className={`${CARD} flex flex-col justify-between p-5 sm:p-6 md:col-span-2 lg:col-span-1 lg:row-span-2`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
              <dt>{t('dash.kpi.total')}</dt>
              <PriceNote prices={m.pnl.prices} locale={locale} testId="kpi-price-source" />
            </div>
            <dd
              className="num mt-2 text-4xl leading-[1.06] font-extrabold tracking-tight break-words sm:text-[42px]"
              data-testid="kpi-total"
            >
              {s.total === null ? '–' : <AnimatedNumber value={s.total} format={cash} />}
            </dd>
            {s.total !== null && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <p
                  className={`num inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${toneBadge(s.gain)}`}
                  title={t('dash.kpi.gainTip')}
                  data-testid="kpi-gain"
                >
                  <span className="font-medium opacity-85">{t('dash.kpi.gain')}</span>
                  <AnimatedNumber value={s.gain} format={(v) => signed(v, sym, locale)} />
                  {s.gainPct !== null && <span>({signedPct(s.gainPct, locale)})</span>}
                </p>
              </div>
            )}
            {s.hasDividends && s.held !== null && (
              <p className="num mt-2.5 text-xs text-muted-foreground">
                {t('dash.kpi.totalNote', { held: cash(s.held), div: cash(s.divNet) })}
              </p>
            )}

            {/* Compact breakdown strip bridging headline value and sparkline */}
            {s.total !== null && (
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[10px] text-muted-foreground">
                    {locale === 'th' ? 'ต้นทุนที่ถือ' : 'Held cost'}
                  </p>
                  <p className="num mt-0.5 truncate text-xs font-semibold">
                    {cash(m.pnl.held.reduce((acc, h) => acc + h.cost, 0))}
                  </p>
                </div>
                <div className="min-w-0 border-l border-border/50 pl-2">
                  <p className="truncate text-[10px] text-muted-foreground">
                    {locale === 'th' ? 'ขายแล้ว' : 'Realized'}
                  </p>
                  <p className={`num mt-0.5 truncate text-xs font-semibold ${tone(s.realized)}`}>
                    {signed(s.realized, sym, locale)}
                  </p>
                </div>
                <div className="min-w-0 border-l border-border/50 pl-2">
                  <p className="truncate text-[10px] text-muted-foreground">
                    {locale === 'th' ? 'ยังไม่ขาย' : 'Unrealized'}
                  </p>
                  <p className={`num mt-0.5 truncate text-xs font-semibold ${tone(s.unrealized)}`}>
                    {signed(s.unrealized, sym, locale)}
                  </p>
                </div>
              </div>
            )}
          </div>

          <Sparkline values={s.spark} dates={m.capital.dates} locale={locale} label={t('dash.kpi.spark')} />
        </div>

        {/* Row 1, Col 2: Net Invested */}
        <Tile
          label={t('dash.kpi.invested')}
          value={cash(k.invested)}
          sub={
            s.bought !== null && s.sold !== null
              ? t('dash.kpi.boughtSold', { bought: cash(s.bought), sold: cash(s.sold) })
              : k.investedOther !== null
                ? `≈ ${other}${money(k.investedOther, locale)}`
                : undefined
          }
          bar={buySellBar}
          testId="kpi-invested"
        />

        {/* Row 1, Col 3: Realized P&L */}
        <Tile
          label={t('dash.kpi.realized')}
          value={signed(s.realized, sym, locale)}
          className={tone(s.realized)}
          sub={
            s.winRate === null
              ? undefined
              : t('dash.kpi.winRate', { pct: pct(s.winRate, locale, 0), count: maskCount(s.sells) })
          }
          bar={winRateBar}
          testId="kpi-realized"
        />

        {/* Row 2, Col 2: Net Dividends */}
        <DividendTile
          dividends={m.dividends}
          value={signed(s.divNet, sym, locale)}
          valueClass={tone(s.divNet)}
          sub={s.hasDividends ? t('dash.kpi.wht', { amount: cash(s.divWht) }) : t('dash.kpi.noDiv')}
          cash={cash}
          locale={locale}
          className={CARD}
        />

        {/* Row 2, Col 3: Unrealized P&L */}
        <UnrealizedTile
          held={m.pnl.held}
          value={signed(s.unrealized, sym, locale)}
          valueClass={tone(s.unrealized)}
          sub={s.unrealizedPct === null ? undefined : t('dash.kpi.onCost', { pct: signedPct(s.unrealizedPct, locale) })}
          signedCash={(v) => signed(v, sym, locale)}
          signedPct={(v) => signedPct(v, locale)}
          tone={tone}
          className={CARD}
        />
      </motion.dl>

      {/* 2. Five Standalone Bento Telemetry Cards */}
      <motion.dl
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30, delay: 0.06 }}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        <Stat
          icon={ShoppingCart}
          label={t('dash.kpi.buys')}
          value={maskCount(k.buys.toLocaleString(locale))}
          sub={s.avgBuy === null ? undefined : t('dash.kpi.avgBuy', { amount: cash(s.avgBuy) })}
          testId="kpi-buys"
        />
        <Stat
          icon={Layers}
          label={t('dash.kpi.tickers')}
          value={maskCount(k.tickers.toLocaleString(locale))}
          sub={
            s.top === null ? undefined : t('dash.kpi.top', { symbol: s.top.symbol, pct: pct(s.top.weight, locale, 0) })
          }
          testId="kpi-tickers"
          to="/holdings"
        />
        <Stat
          icon={Receipt}
          label={t('dash.kpi.fees')}
          value={`฿${money(k.feeTHB, locale)}`}
          sub={t('dash.kpi.feeShare', { pct: pct(k.feePct, locale, 2) })}
          testId="kpi-fees"
        />
        <Stat
          icon={ArrowLeftRight}
          label={t('dash.kpi.fx')}
          value={k.avgFx === null ? '–' : k.avgFx.toFixed(4)}
          sub={s.fxLast === null ? undefined : t('dash.kpi.fxLast', { rate: s.fxLast.toFixed(2) })}
          testId="kpi-fx"
        />
        <Stat
          icon={Flame}
          label={t('dash.kpi.streak')}
          value={t('dash.kpi.months', { count: k.streak })}
          sub={t('dash.kpi.streakMax', { count: k.streakMax })}
          testId="kpi-streak"
          spanFullOnMobile
        />
      </motion.dl>
    </section>
  );
}
