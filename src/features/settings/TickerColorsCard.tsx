import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Palette, Pencil, RotateCcw } from 'lucide-react';
import { getDb } from '@/db/dexie';
import { Card, CardTitle } from '@/components/ui/card';
import { CustomSelect } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel, isOptionSymbol } from '@/domain/options';
import { usePrefs } from '@/app/prefs';
import { cn } from '@/lib/cn';
import {
  ensureColors,
  readColorStore,
  resetUserColors,
  setTickerSector,
  setUserColor,
} from '@/features/colors/colorStore';
import { SECTOR_HUE, type AutoColor, type SectorKey } from '@/features/colors/tickerColors';

/** Unknown first: that's where the user has something to do. */
const SECTOR_ORDER: SectorKey[] = ['Unknown', ...(Object.keys(SECTOR_HUE) as SectorKey[])];

/** Light swatches get a dark pencil, dark ones a white pencil (relative luminance of #rrggbb). */
function iconOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? '#1f2328' : '#ffffff';
}

/**
 * A colour swatch that looks clickable: the colour, a pencil on it, and the native picker on top (invisible).
 * While the user drags in the picker only the swatch follows; the colour is saved once, when the picker closes
 * (the native `change` event) or the swatch loses focus. Saving on every drag step wrote IndexedDB dozens of times.
 */
function ColorSwatch({
  color,
  label,
  onChange,
  testId,
}: {
  color: string;
  label: string;
  onChange(color: string): void;
  testId: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const commit = useRef<() => void>(() => undefined);
  useEffect(() => {
    commit.current = () => {
      const v = input.current?.value;
      if (v && v.toLowerCase() !== color.toLowerCase()) onChange(v);
      setDraft(null);
    };
  });
  // React's onChange is the browser's `input` event (every drag step); `change` fires once, when the pick is done.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const done = () => commit.current();
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);
  const shown = draft ?? color;
  return (
    <span
      className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-lg shadow-sm ring-1 ring-border transition focus-within:ring-2 focus-within:ring-ring hover:scale-105 hover:ring-2 hover:ring-ring"
      style={{ backgroundColor: shown }}
      title={label}
    >
      <Pencil className="pointer-events-none size-4" style={{ color: iconOn(shown) }} aria-hidden />
      <input
        ref={input}
        type="color"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        value={shown}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== null && commit.current()}
        data-testid={testId}
      />
    </span>
  );
}

/**
 * Ticker colours (shared by every Dashboard chart): grouped by sector, each with a colour picker. A picked colour
 * overrides the automatic, sector-toned one until reset.
 */
type KindFilter = 'stocks' | 'all' | 'options';

export function TickerColorsCard() {
  const { t } = useTranslation();
  const th = usePrefs((s) => s.locale) === 'th';
  const [q, setQ] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('stocks');
  const [sectorFilter, setSectorFilter] = useState<SectorKey | 'ALL'>('ALL');
  // Give tickers imported since the Dashboard was last opened their colour, so the list is complete.
  useEffect(() => {
    void getDb()
      .transactions.toArray()
      .then((txs) => ensureColors(getDb(), txs));
  }, []);
  const store = useLiveQuery(() => readColorStore(getDb()));

  const counts = useMemo(() => {
    if (!store) return { total: 0, stocks: 0, options: 0 };
    const entries = Object.keys(store.auto);
    const options = entries.filter((s) => isOptionSymbol(s)).length;
    return { total: entries.length, stocks: entries.length - options, options };
  }, [store]);

  const byKind = useMemo((): [string, AutoColor][] => {
    if (!store) return [];
    return Object.entries(store.auto).filter(([s]) => {
      const isOpt = isOptionSymbol(s);
      if (kindFilter === 'stocks') return !isOpt;
      if (kindFilter === 'options') return isOpt;
      return true;
    });
  }, [store, kindFilter]);

  const sectorCounts = useMemo(() => {
    const m = new Map<SectorKey, number>();
    for (const [, a] of byKind) m.set(a.sector, (m.get(a.sector) ?? 0) + 1);
    return SECTOR_ORDER.filter((sec) => (m.get(sec) ?? 0) > 0).map((sec) => ({ sector: sec, count: m.get(sec)! }));
  }, [byKind]);

  const groups = useMemo(() => {
    if (!store) return [];
    const needle = q.trim().toLowerCase();
    return SECTOR_ORDER.filter((sec) => sectorFilter === 'ALL' || sec === sectorFilter)
      .map((sector) => ({
        sector,
        tickers: byKind
          .filter(
            ([s, a]) =>
              a.sector === sector &&
              (!needle || s.toLowerCase().includes(needle) || formatOptionLabel(s, true).toLowerCase().includes(needle)),
          )
          .map(([symbol, a]) => ({ symbol, auto: a.color, user: store.user[symbol] }))
          .sort((a, b) => a.symbol.localeCompare(b.symbol)),
      }))
      .filter((g) => g.tickers.length > 0);
  }, [store, byKind, q, sectorFilter]);

  const total = counts.total;
  const custom = store ? Object.keys(store.user).length : 0;
  const unknown = byKind.filter(([, a]) => a.sector === 'Unknown').length;

  return (
    <Card className="space-y-4" id="colors" data-testid="ticker-colors">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Palette className="size-5" aria-hidden /> {t('settings.colors.title')}
        </CardTitle>
        {counts.options > 0 && (
          <SegmentedControl
            size="sm"
            value={kindFilter}
            onChange={(v) => {
              setKindFilter(v);
              setSectorFilter('ALL');
            }}
            options={[
              { value: 'stocks', label: `${th ? 'เฉพาะหุ้น/ETF' : 'Stocks/ETFs'} (${counts.stocks})` },
              { value: 'all', label: `${th ? 'ทั้งหมด' : 'All'} (${counts.total})` },
              { value: 'options', label: `${th ? 'เฉพาะ Option' : 'Options'} (${counts.options})` },
            ]}
          />
        )}
      </div>
      <p className="text-sm text-muted-foreground">{t('settings.colors.body')}</p>
      {unknown > 0 && (
        <p className="rounded-lg bg-warn/15 p-3 text-sm" data-testid="colors-unknown">
          {t('settings.colors.unknownHint', { count: unknown })}
        </p>
      )}
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">{t('settings.colors.empty')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              className="h-11 min-w-0 flex-1 basis-48 rounded-xl border bg-background px-3 text-sm"
              placeholder={t('settings.colors.search', { count: byKind.length })}
              aria-label={t('settings.colors.search', { count: byKind.length })}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={custom === 0}
              onClick={() => void resetUserColors(getDb())}
              data-testid="colors-reset-all"
            >
              <RotateCcw className="size-4" aria-hidden /> {t('settings.colors.resetAll', { count: custom })}
            </Button>
          </div>
          {sectorCounts.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={th ? 'กรองตามหมวดธุรกิจ' : 'Filter by sector'}>
              <button
                type="button"
                onClick={() => setSectorFilter('ALL')}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs font-medium transition',
                  sectorFilter === 'ALL'
                    ? 'border-primary/40 bg-primary/12 text-primary'
                    : 'border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {th ? 'ทุกหมวด' : 'All'} ({byKind.length})
              </button>
              {sectorCounts.map(({ sector, count }) => (
                <button
                  key={sector}
                  type="button"
                  onClick={() => setSectorFilter(sectorFilter === sector ? 'ALL' : sector)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition',
                    sectorFilter === sector
                      ? 'border-primary/40 bg-primary/12 text-primary'
                      : sector === 'Unknown'
                        ? 'border-warn/40 bg-warn/10 text-warn hover:bg-warn/15'
                        : 'border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {t(`dash.sector.${sector}`)} ({count})
                </button>
              ))}
            </div>
          )}
          <div className="max-h-[28rem] space-y-4 overflow-auto pr-1">
            {groups.map((g) => (
              <section key={g.sector} aria-label={t(`dash.sector.${g.sector}`)}>
                <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {t(`dash.sector.${g.sector}`)}
                </h3>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                  {g.tickers.map((x) => (
                    <li key={x.symbol} className="flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-muted">
                      <ColorSwatch
                        color={x.user ?? x.auto}
                        label={t('settings.colors.pick', { symbol: x.symbol })}
                        onChange={(c) => void setUserColor(getDb(), x.symbol, c)}
                        testId={`color-${x.symbol}`}
                      />
                      <TickerLogo symbol={x.symbol} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{formatOptionLabel(x.symbol, true)}</span>
                      <CustomSelect
                        className="h-8 max-w-32 px-2.5 text-xs"
                        value={g.sector}
                        aria-label={t('settings.colors.sector', { symbol: x.symbol })}
                        onChange={(e) => void setTickerSector(getDb(), x.symbol, e.target.value as SectorKey)}
                        data-testid={`sector-${x.symbol}`}
                      >
                        {SECTOR_ORDER.map((s) => (
                          <option key={s} value={s}>
                            {t(`dash.sector.${s}`)}
                          </option>
                        ))}
                      </CustomSelect>
                      {x.user && (
                        <button
                          type="button"
                          className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-border"
                          title={t('settings.colors.reset')}
                          aria-label={`${t('settings.colors.reset')}: ${x.symbol}`}
                          onClick={() => void setUserColor(getDb(), x.symbol, null)}
                        >
                          <RotateCcw className="size-4" aria-hidden />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
