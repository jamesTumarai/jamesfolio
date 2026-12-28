import { useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { monthLabel, type Locale } from './fmt';
import type { DividendModel } from './wealthModel';
import { buildDividendDigest } from './dividendDigest';

interface DividendTileProps {
  dividends: Pick<DividendModel, 'months' | 'net'>;
  /** The headline net and withholding, as the summary card reads them from the bridge. */
  value: string;
  valueClass: string;
  sub: string;
  cash: (v: number) => string;
  locale: Locale;
  className: string;
}

/** Bars of net per month; shape only, so they give nothing away when numbers are hidden. */
function MonthBars({
  recent,
  cash,
  locale,
}: Pick<DividendTileProps, 'cash' | 'locale'> & { recent: { month: string; net: number }[] }) {
  const { t } = useTranslation();
  const max = Math.max(...recent.map((m) => m.net), 0) || 1;
  return (
    <figure className="mt-3 flex flex-1 flex-col justify-end" data-testid="kpi-div-bars">
      <div
        className="flex h-16 items-end gap-1 border-b border-border/60 pb-px"
        role="img"
        aria-label={t('dash.kpi.divBars')}
      >
        {recent.map((m) => {
          const isPeak = m.net > 0 && m.net === max;
          const pctH = Math.max(0, m.net / max) * 100;
          return (
            <span
              key={m.month}
              className={`min-h-[2px] flex-1 rounded-t-[4px] transition-colors ${
                m.net <= 0
                  ? 'bg-muted/70'
                  : isPeak
                    ? 'bg-positive'
                    : 'bg-positive/65 hover:bg-positive/90'
              }`}
              style={{ height: m.net <= 0 ? '2px' : `${Math.max(10, pctH)}%` }}
              title={`${monthLabel(m.month, locale)}: ${cash(m.net)}`}
            />
          );
        })}
      </div>
      <figcaption className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>{monthLabel(recent[0]!.month, locale)}</span>
        <span>{monthLabel(recent.at(-1)!.month, locale)}</span>
      </figcaption>
    </figure>
  );
}

/** The "net dividends" card: the total, then the last months as bars, the monthly average and the net per year. */
export function DividendTile({ dividends, value, valueClass, sub, cash, locale, className }: DividendTileProps) {
  const { t } = useTranslation();
  const d = useMemo(() => buildDividendDigest(dividends), [dividends]);
  return (
    <div className={`${className} group flex flex-col p-4 sm:p-5`}>
      <div className="flex items-center justify-between gap-2">
        <dt className="truncate text-xs font-medium text-muted-foreground">{t('dash.kpi.div')}</dt>
        <Link
          to="/dividends"
          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground/75 transition-colors hover:text-primary"
          aria-label={t('dash.kpi.div')}
        >
          <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </Link>
      </div>
      <dd className={`num mt-1 text-xl font-bold tracking-tight break-words sm:text-[22px] ${valueClass}`} data-testid="kpi-div">
        {value}
      </dd>
      <dd className="num mt-0.5 text-xs break-words text-muted-foreground">{sub}</dd>
      {d.recent.length > 0 && (
        <dd className="flex flex-1 flex-col justify-between">
          <MonthBars recent={d.recent} cash={cash} locale={locale} />
          <p className="num mt-2 text-xs text-muted-foreground" data-testid="kpi-div-avg">
            {t('dash.kpi.divAvg', { amount: cash(d.monthlyAvg ?? 0) })}
            {d.best &&
              ` · ${t('dash.kpi.divBest', { month: monthLabel(d.best.month, locale), amount: cash(d.best.net) })}`}
          </p>
          <ul className="num mt-2.5 space-y-1 border-t border-border/50 pt-2 text-xs" data-testid="kpi-div-years">
            {d.byYear.map((y) => (
              <li key={y.year} className="flex justify-between gap-2">
                <span className="text-muted-foreground">{locale === 'th' ? Number(y.year) + 543 : y.year}</span>
                <span className="font-semibold">{cash(y.net)}</span>
              </li>
            ))}
          </ul>
        </dd>
      )}
    </div>
  );
}
