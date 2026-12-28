import { getTickerLogoUri, useLogoVersion } from '@/lib/tickerLogos';
import { cn } from '@/lib/cn';

interface TickerLogoProps {
  symbol: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASS = {
  xs: 'size-4 rounded-[4px]',
  sm: 'size-5 rounded-[5px]',
  md: 'size-7 rounded-lg',
  lg: 'size-9 rounded-xl',
};

/**
 * Retina-crisp stock, ETF, and OCC option brand logo (128×128 real official logo composited with
 * auto-contrast badge, instant crisp SVG fallback while loading or offline).
 */
export function TickerLogo({ symbol, size = 'sm', className }: TickerLogoProps) {
  // Subscribe so the logo seamlessly upgrades to the real composited HD PNG as soon as it loads
  useLogoVersion();
  return (
    <img
      src={getTickerLogoUri(symbol)}
      alt=""
      aria-hidden
      decoding="async"
      className={cn('shrink-0 object-cover ring-1 ring-border/40', SIZE_CLASS[size], className)}
    />
  );
}
