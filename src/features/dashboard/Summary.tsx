import { useTranslation } from 'react-i18next';
import { Lightbulb } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { monthLabel, pct } from './fmt';
import { maskCount } from '@/lib/maskState';
import type { DashboardModel } from './model';
import type { Insight } from './insights';

function text(i: Insight, t: (k: string, o?: Record<string, unknown>) => string, locale: 'th' | 'en'): string {
  switch (i.key) {
    case 'busyMonth':
      return t('dash.insight.busyMonth', {
        symbol: i.symbol,
        count: maskCount(i.count),
        ratio: maskCount(i.ratio.toFixed(1)),
        month: monthLabel(i.month, locale),
      });
    case 'dipBuyer':
      return t('dash.insight.dipBuyer', { symbol: i.symbol, pct: pct(i.pct, locale, 0), buys: maskCount(i.buys) });
    case 'concentrated':
      return t('dash.insight.concentrated', { symbol: i.symbol, pct: pct(i.pct, locale, 0) });
    case 'streakRecord':
      return t('dash.insight.streakRecord', { count: i.months });
    case 'cheapestFx':
      return t('dash.insight.cheapestFx', {
        month: monthLabel(i.month, locale),
        fx: i.fx.toFixed(2),
        avg: i.avgFx.toFixed(2),
      });
    case 'feeDrop':
      return t('dash.insight.feeDrop', { recent: pct(i.recentPct, locale, 2), earlier: pct(i.earlierPct, locale, 2) });
  }
}

/** #14 Insight cards: rule-based sentences from templates, no AI, no network. */
export function Insights({ m, locale }: { m: DashboardModel; locale: 'th' | 'en' }) {
  const { t } = useTranslation();
  if (m.insights.length === 0) return null;
  return (
    <ul className="grid gap-3 md:grid-cols-2" aria-label={t('dash.insight.title')} data-testid="insights">
      {m.insights.map((i) => {
        const sym = 'symbol' in i ? i.symbol : null;
        return (
          <li
            key={i.key}
            className="flex items-start gap-3 rounded-card border border-border/80 bg-card px-4 py-3.5 text-sm card-hover"
          >
            {sym ? (
              <span className="mt-0.5 shrink-0">
                <TickerLogo symbol={sym} size="sm" />
              </span>
            ) : (
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Lightbulb className="size-3.5" aria-hidden />
              </span>
            )}
            <span className="leading-relaxed text-foreground/90">{text(i, t, locale)}</span>
          </li>
        );
      })}
    </ul>
  );
}
