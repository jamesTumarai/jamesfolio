import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { maskCount } from '@/lib/maskState';
import { useTickerDrawer } from '@/app/tickerDrawerStore';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import type { HeldReturn } from './pnlModel';
import { buildUnrealizedDigest, SEGMENTS, upSegments, type HeldGain } from './unrealizedDigest';

interface UnrealizedTileProps {
  held: readonly Pick<HeldReturn, 'symbol' | 'value' | 'cost' | 'returnPct'>[];
  value: string;
  valueClass: string;
  sub: string | undefined;
  /** "+฿1,234.00" / "−฿1,234.00". */
  signedCash: (v: number) => string;
  signedPct: (v: number) => string;
  tone: (v: number) => string;
  className: string;
}

interface GainListProps {
  title: string;
  rows: HeldGain[];
  testId: string;
  onSelect: (symbol: string) => void;
}

/** Up vs down tickers as a row of crisp blocks; shape only, so it gives nothing away when numbers are hidden. */
function UpDownBar({ up, down }: { up: number; down: number }) {
  const { t } = useTranslation();
  if (up + down === 0) return null;
  const filled = upSegments(up, down);
  return (
    <figure className="mt-3" data-testid="kpi-unrealized-split">
      <div className="flex h-2 gap-1" role="img" aria-label={t('dash.kpi.upDown', { up, down })}>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span
            key={i}
            className={`flex-1 rounded-[3px] ${i < filled ? 'bg-positive/80' : 'bg-negative/30'}`}
          />
        ))}
      </div>
      <figcaption className="num mt-1.5 text-[11px] text-muted-foreground">
        {t('dash.kpi.upDown', { up: maskCount(up), down: maskCount(down) })}
      </figcaption>
    </figure>
  );
}

type Fmt = Pick<UnrealizedTileProps, 'signedCash' | 'signedPct' | 'tone'>;

function GainList({ title, rows, testId, fmt, onSelect }: GainListProps & { fmt: Fmt }) {
  if (!rows.length) return null;
  return (
    <div className="mt-2.5 border-t border-border/50 pt-2">
      <p className="mb-1 text-[10px] font-medium text-muted-foreground">{title}</p>
      <ul className="num space-y-0.5 text-xs" data-testid={testId}>
        {rows.map((r) => (
          <li key={r.symbol}>
            <button
              type="button"
              onClick={() => onSelect(r.symbol)}
              className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded-lg px-1.5 py-0.5 text-left transition-colors hover:bg-muted/55"
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <TickerLogo symbol={r.symbol} size="xs" />
                <span className="truncate font-semibold text-foreground">{formatOptionLabel(r.symbol, true)}</span>
              </span>
              <span className={fmt.tone(r.gain)}>{fmt.signedCash(r.gain)}</span>
              {r.returnPct !== null && (
                <span
                  className={`min-w-[3.4rem] rounded-md px-1.5 py-0.5 text-right text-[11px] font-semibold ${
                    r.returnPct >= 0 ? 'bg-positive/10 text-positive' : 'bg-negative/10 text-negative'
                  }`}
                >
                  {fmt.signedPct(r.returnPct)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The "unrealized gain" card: the total, then how many tickers are up or down and the largest gains and losses. */
export function UnrealizedTile(p: UnrealizedTileProps) {
  const { t } = useTranslation();
  const openTicker = useTickerDrawer((s) => s.open);
  const d = useMemo(() => buildUnrealizedDigest(p.held), [p.held]);

  return (
    <div className={`${p.className} flex flex-col p-4 sm:p-5`}>
      <dt className="truncate text-xs font-medium text-muted-foreground">{t('dash.kpi.unrealized')}</dt>
      <dd
        className={`num mt-1 text-xl font-bold tracking-tight break-words sm:text-[22px] ${p.valueClass}`}
        data-testid="kpi-unrealized"
      >
        {p.value}
      </dd>
      <dd className="num mt-0.5 text-xs break-words text-muted-foreground">{p.sub ?? '\u00A0'}</dd>
      {d.up + d.down > 0 && (
        <dd className="mt-auto">
          <UpDownBar up={d.up} down={d.down} />
          <GainList
            title={t('dash.kpi.topUp')}
            rows={d.gainers}
            testId="kpi-unrealized-up"
            fmt={p}
            onSelect={openTicker}
          />
          <GainList
            title={t('dash.kpi.topDown')}
            rows={d.losers}
            testId="kpi-unrealized-down"
            fmt={p}
            onSelect={openTicker}
          />
        </dd>
      )}
    </div>
  );
}
