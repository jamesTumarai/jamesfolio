import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Clock, KeyRound, RefreshCw } from 'lucide-react';
import { MotionCard } from '@/components/ui/page-motion';
import { toast } from '@/components/ui/toast';
import { dayLabel } from '@/features/dashboard/fmt';
import { exchangesOf } from '@/features/dashboard/marketPrices';
import { refreshQuotes } from '@/features/experimental/latestQuote';
import { PriceError, readApiKey, readConsent } from '@/features/experimental/twelveData';
import type { EnrichedPosition, PortfolioSnapshot } from '@/features/tools/usePortfolioData';
import { cn } from '@/lib/cn';

type Locale = 'th' | 'en';

const STALE_DAYS = 4;

const PILL =
  'inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 bg-transparent px-3.5 text-xs font-semibold text-foreground transition hover:border-foreground/25 hover:bg-muted/50 disabled:opacity-60';

const priced = (positions: readonly EnrichedPosition[]) =>
  positions.filter((p) => p.instrument === 'STOCK' && p.market === 'OFFSHORE');

const ageDays = (day: string, today: string) =>
  Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);

export const isStale = (p: Pick<EnrichedPosition, 'priceAsOf'>, today: string) =>
  !!p.priceAsOf && ageDays(p.priceAsOf, today) > STALE_DAYS;

export function PriceDate({ p, locale }: { p: EnrichedPosition; locale: Locale }) {
  const th = locale === 'th';
  if (!p.priceAsOf) return null;
  const time = p.priceAt
    ? new Date(p.priceAt).toLocaleString(th ? 'th-TH-u-ca-buddhist' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : dayLabel(p.priceAsOf, locale);
  const source =
    p.priceSource === 'MARKET'
      ? th
        ? 'ราคาตลาด'
        : 'Market'
      : p.priceSource === 'STATEMENT'
        ? th
          ? 'ใบแจ้งยอด'
          : 'Statement'
        : th
          ? 'ราคาที่เทรดล่าสุด'
          : 'Last trade';
  const stale = isStale(p, new Date().toISOString().slice(0, 10));
  return (
    <div className={cn('text-[11px] font-normal', stale ? 'text-warn' : 'text-muted-foreground')} data-unmasked>
      {source} {time}
    </div>
  );
}

export function PriceUpdateButton({ data, locale }: { data: PortfolioSnapshot; locale: Locale }) {
  const { t } = useTranslation();
  const th = locale === 'th';
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const held = priced(data.positions);
  if (held.length === 0) return null;

  if (!readApiKey().trim() || !readConsent()) {
    return (
      <Link to="/experimental" className={PILL}>
        <KeyRound className="size-3.5" aria-hidden />
        {th ? 'ใส่ key เพื่อดึงราคา' : 'Add key for prices'}
      </Link>
    );
  }

  const run = async () => {
    const exchange = exchangesOf(data.transactions);
    const wanted = [{ symbol: 'USD/THB' }, ...held.map((p) => ({ symbol: p.symbol, exchange: exchange.get(p.symbol) }))];
    setProgress({ done: 0, total: wanted.length });
    try {
      const { missing } = await refreshQuotes(wanted, readApiKey().trim(), (done, total) => setProgress({ done, total }));
      if (missing.length > 0) {
        toast.info(th ? `ไม่มีราคาของ ${missing.join(', ')}` : `No price for ${missing.join(', ')}`);
      } else {
        toast.success(th ? 'อัปเดตราคาแล้ว' : 'Prices updated');
      }
    } catch (e) {
      toast.error(t(`exp.error.${e instanceof PriceError ? e.kind : 'UNKNOWN'}`));
    } finally {
      setProgress(null);
    }
  };

  return (
    <button type="button" onClick={() => void run()} disabled={!!progress} className={PILL} data-testid="price-update">
      <RefreshCw className={cn('size-3.5', progress && 'animate-spin')} aria-hidden />
      {progress ? `${progress.done}/${progress.total}` : th ? 'อัปเดตราคา' : 'Update prices'}
    </button>
  );
}

export function StalePriceStrip({ data, locale }: { data: PortfolioSnapshot; locale: Locale }) {
  const th = locale === 'th';
  const today = new Date().toISOString().slice(0, 10);
  const stale = priced(data.positions).filter((p) => isStale(p, today));
  if (stale.length === 0) return null;
  const oldest = stale.map((p) => p.priceAsOf!).sort()[0]!;
  return (
    <MotionCard
      delay={0.01}
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-amber-500/30 bg-amber-500/[0.05] px-4 py-3 text-xs"
    >
      <span className="inline-flex items-center gap-1.5 font-bold text-amber-500" data-testid="price-stale">
        <Clock className="size-3.5" aria-hidden />
        {th ? `ราคาเก่า ${ageDays(oldest, today)} วัน` : `Prices are ${ageDays(oldest, today)} days old`}
      </span>
      <span className="text-muted-foreground" data-unmasked>
        {th
          ? `${stale.map((p) => p.symbol).join(', ')} ราคาเก่าสุดวันที่ ${dayLabel(oldest, locale)} กำไร/ขาดทุนด้านล่างอาจไม่ตรงกับตอนนี้`
          : `${stale.map((p) => p.symbol).join(', ')} use old prices, the oldest from ${dayLabel(oldest, locale)}; P&L below may be out of date`}
      </span>
    </MotionCard>
  );
}
