import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, X } from 'lucide-react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { OptionModeControl } from '@/components/OptionModeControl';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel, type OptionMode } from '@/domain/options';
import { cn } from '@/lib/cn';
import type { ISODate } from '@/domain/types';
import type { DashFilters } from './model';

export type Preset = 'all' | 'ytd' | '12m' | 'lastYear' | 'custom';

/** Date range for a preset, relative to today (local date). */
function presetRange(p: Preset, today: ISODate): { from?: ISODate; to?: ISODate } {
  const y = Number(today.slice(0, 4));
  if (p === 'ytd') return { from: `${y}-01-01` };
  if (p === 'lastYear') return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  if (p === '12m') {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    d.setUTCDate(d.getUTCDate() + 1);
    return { from: d.toISOString().slice(0, 10) };
  }
  return {};
}

interface FiltersProps {
  value: DashFilters;
  preset: Preset;
  symbols: string[];
  hasThai: boolean;
  hasOptions?: boolean;
  today: ISODate;
  onOptionMode?: (mode: OptionMode) => void;
  onChange(f: DashFilters, preset: Preset): void;
}

/** Global filters (spec §6.1 top bar): date range, tickers, options mode, THB/USD and market. */
export function Filters({ value, preset, symbols, hasThai, hasOptions, today, onOptionMode, onChange }: FiltersProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const pickerId = useId();
  const pickerButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      pickerButton.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const shown = useMemo(() => symbols.filter((s) => s.toLowerCase().includes(q.toLowerCase())), [symbols, q]);
  const setPreset = (p: Preset) => {
    const { from: _f, to: _t, ...rest } = value;
    onChange({ ...rest, ...presetRange(p, today) }, p);
  };
  const toggle = (s: string) =>
    onChange(
      { ...value, symbols: value.symbols.includes(s) ? value.symbols.filter((x) => x !== s) : [...value.symbols, s] },
      preset,
    );

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="dash-filters">
      <SegmentedControl
        value={preset}
        ariaLabel={t('dash.filters.range')}
        onChange={setPreset}
        options={(['all', 'ytd', '12m', 'lastYear', 'custom'] as const).map((p) => ({
          value: p,
          label: t(`dash.filters.${p}`),
          testId: `preset-${p}`,
        }))}
      />
      <AnimatePresence initial={false}>
        {preset === 'custom' && (
          <motion.span
            key="custom-dates"
            initial={{ opacity: 0, width: 0, scale: 0.96 }}
            animate={{ opacity: 1, width: 'auto', scale: 1 }}
            exit={{ opacity: 0, width: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center gap-1 overflow-hidden"
          >
            <input
              type="date"
              className="h-10 pointer-coarse:h-11 rounded-lg border bg-background px-2 text-sm"
              value={value.from ?? ''}
              aria-label={t('dash.filters.from')}
              onChange={(e) => onChange({ ...value, from: e.target.value || undefined }, 'custom')}
            />
            –
            <input
              type="date"
              className="h-10 pointer-coarse:h-11 rounded-lg border bg-background px-2 text-sm"
              value={value.to ?? ''}
              aria-label={t('dash.filters.to')}
              onChange={(e) => onChange({ ...value, to: e.target.value || undefined }, 'custom')}
            />
          </motion.span>
        )}
      </AnimatePresence>

      <div className="relative">
        <button
          type="button"
          className={cn(
            'inline-flex min-h-10 pointer-coarse:min-h-11 items-center gap-1.5 rounded-xl border border-border/80 bg-card/85 px-3 text-sm font-medium shadow-xs backdrop-blur-sm transition-all hover:border-foreground/25 hover:bg-card',
            open && 'border-primary/60 ring-2 ring-primary/20',
          )}
          ref={pickerButton}
          aria-haspopup="true"
          aria-expanded={open}
          aria-controls={open ? pickerId : undefined}
          onClick={() => setOpen((v) => !v)}
          data-testid="ticker-picker"
        >
          {value.symbols.length === 0
            ? t('dash.filters.allTickers')
            : t('dash.filters.tickers', { count: value.symbols.length })}
          <ChevronDown
            className={cn('size-4 text-muted-foreground transition-transform duration-200', open && 'rotate-180 text-primary')}
            aria-hidden
          />
        </button>
        <AnimatePresence>
          {open && (
            <motion.div
              id={pickerId}
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.96 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="absolute z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] origin-top-left rounded-2xl border border-border/80 bg-card/95 p-2.5 shadow-2xl backdrop-blur-xl"
            >
              <input
                className="mb-2 h-9 w-full rounded-xl border bg-background/80 px-3 text-sm"
                placeholder={t('dash.filters.search')}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label={t('dash.filters.search')}
              />
              <ul className="max-h-64 overflow-auto">
                {shown.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      className="flex min-h-9 pointer-coarse:min-h-11 w-full items-center justify-between rounded-xl px-2.5 text-left text-sm transition-colors hover:bg-muted/80"
                      aria-pressed={value.symbols.includes(s)}
                      onClick={() => toggle(s)}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <TickerLogo symbol={s} size="xs" />
                        <span className={cn('truncate', value.symbols.includes(s) && 'font-semibold text-primary')}>
                          {formatOptionLabel(s, true)}
                        </span>
                      </span>
                      {value.symbols.includes(s) && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex justify-between border-t pt-2">
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                  onClick={() => onChange({ ...value, symbols: [] }, preset)}
                >
                  {t('dash.filters.clear')}
                </button>
                <button type="button" className="text-xs font-semibold text-primary" onClick={() => setOpen(false)}>
                  {t('dash.filters.done')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {value.symbols.map((s) => (
        <button
          key={s}
          type="button"
          className="inline-flex h-8 pointer-coarse:h-11 items-center gap-1.5 rounded-full bg-primary/10 px-2.5 pointer-coarse:px-3 text-xs font-medium text-primary"
          onClick={() => toggle(s)}
          aria-label={t('dash.filters.remove', { symbol: s })}
        >
          <TickerLogo symbol={s} size="xs" />
          {formatOptionLabel(s, true)} <X className="size-3" aria-hidden />
        </button>
      ))}

      {hasOptions && onOptionMode && (
        <OptionModeControl
          value={value.optionMode ?? 'group'}
          onChange={(mode) => {
            onOptionMode(mode);
            if (value.symbols.length > 0) onChange({ ...value, optionMode: mode, symbols: [] }, preset);
          }}
        />
      )}

      <div className="ml-auto flex gap-2">
        {hasThai && (
          <SegmentedControl
            value={value.market}
            ariaLabel={t('dash.filters.market')}
            onChange={(mk) => onChange({ ...value, market: mk, symbols: [] }, preset)}
            options={(['OFFSHORE', 'TH'] as const).map((mk) => ({
              value: mk,
              label: t(`dash.filters.${mk}`),
            }))}
          />
        )}
        {value.market === 'OFFSHORE' && (
          <SegmentedControl
            value={value.currency}
            ariaLabel={t('dash.filters.currency')}
            onChange={(c) => onChange({ ...value, currency: c }, preset)}
            options={(['THB', 'USD'] as const).map((c) => ({
              value: c,
              label: c,
              testId: `currency-${c}`,
            }))}
          />
        )}
      </div>
    </div>
  );
}
