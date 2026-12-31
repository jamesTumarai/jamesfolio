import { useState } from 'react';
import { cn } from '@/lib/cn';

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label?: string;
  valueLabel?: string;
  minLabel?: string;
  maxLabel?: string;
  className?: string;
  accent?: 'primary' | 'positive' | 'negative';
  /** Allow clicking/tapping the value readout to type any exact number (even outside slider min/max). */
  editable?: boolean;
  /** Optional prefix shown before the numeric input (e.g. '฿', '$'). */
  prefix?: string;
  /** Optional suffix shown after the numeric input (e.g. '%', ' ปี'). */
  suffix?: string;
  /** Hard lower bound for typed input (defaults to unrestricted if min < 0, else 0). */
  inputMin?: number;
  /** Hard upper bound for typed input (defaults to Infinity — allows exceeding slider max). */
  inputMax?: number;
  /** Show leading '+' for positive values when not focused. */
  signed?: boolean;
  /** Decimal precision for idle display. */
  decimals?: number;
}

const FILL_CLASS = {
  primary: 'bg-primary',
  positive: 'bg-positive',
  negative: 'bg-negative',
};

const THUMB_BORDER_CLASS = {
  primary: 'border-primary',
  positive: 'border-positive',
  negative: 'border-negative',
};

/**
 * Matte editorial range slider with smooth filled track AND optional inline free-numeric input.
 * Dragging gives fast exploration; tapping the numeric pill lets users type ANY exact value/decimal.
 */
export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  valueLabel,
  minLabel,
  maxLabel,
  className,
  accent = 'primary',
  editable = true,
  prefix,
  suffix,
  inputMin,
  inputMax,
  signed = false,
  decimals,
}: SliderProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  const clampedForRange = Math.max(min, Math.min(max, value));
  const outOfRange = value < min || value > max;

  const hardMin = inputMin ?? (min < 0 ? -1e9 : 0);
  const hardMax = inputMax ?? 1e12;

  const inferDecimals = () => {
    if (decimals !== undefined) return decimals;
    if (step < 1) {
      const s = String(step);
      const dot = s.indexOf('.');
      return dot === -1 ? 0 : s.length - dot - 1;
    }
    return Number.isInteger(value) ? 0 : 2;
  };

  const formattedIdle = () => {
    if (valueLabel && !prefix && !suffix && !editing) return valueLabel;
    const d = inferDecimals();
    const abs = Math.abs(value).toLocaleString(undefined, {
      minimumFractionDigits: d > 0 && !Number.isInteger(value) ? Math.min(d, 4) : 0,
      maximumFractionDigits: Math.max(d, 4),
    });
    const signStr = value < 0 ? '−' : signed && value > 0 ? '+' : '';
    return `${signStr}${prefix ?? ''}${abs}${suffix ?? ''}`;
  };

  const startEdit = () => {
    setDraft(String(value));
    setEditing(true);
  };

  const commit = (raw: string) => {
    const cleaned = raw.replace(/,/g, '').trim();
    if (cleaned === '' || cleaned === '-' || cleaned === '.') return;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return;
    const next = Math.max(hardMin, Math.min(hardMax, parsed));
    onChange(next);
  };

  const handleInputChange = (raw: string) => {
    setDraft(raw);
    commit(raw);
  };

  const handleBlur = () => {
    commit(draft);
    setEditing(false);
  };

  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || valueLabel || editable) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          {label && <span className="font-medium text-muted-foreground">{label}</span>}
          {editable ? (
            editing ? (
              <div
                className="inline-flex items-center gap-0.5 rounded-lg border border-primary/60 bg-background px-2 py-0.5 shadow-xs"
                data-unmasked
              >
                {prefix && <span className="text-[11px] text-muted-foreground">{prefix}</span>}
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  value={draft}
                  aria-label={label ? `${label} (พิมพ์ค่าเอง)` : 'Custom numeric value'}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onBlur={handleBlur}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleBlur();
                    } else if (e.key === 'Escape') {
                      setEditing(false);
                    }
                  }}
                  className="num w-20 bg-transparent text-right text-xs font-bold text-foreground outline-none"
                />
                {suffix && <span className="text-[11px] text-muted-foreground">{suffix}</span>}
              </div>
            ) : (
              <button
                type="button"
                onClick={startEdit}
                title="คลิกเพื่อพิมพ์ตัวเลขเองได้อิสระ"
                data-unmasked
                className={cn(
                  'num inline-flex items-center gap-1 rounded-lg border border-border/70 bg-muted/40 px-2 py-0.5 text-xs font-bold text-foreground transition-colors hover:border-primary/50 hover:bg-muted/80 focus-visible:outline-2 focus-visible:outline-primary',
                  outOfRange && 'border-primary/50 bg-primary/10 text-primary',
                )}
              >
                <span>{formattedIdle()}</span>
              </button>
            )
          ) : (
            valueLabel && (
              <span className="num font-bold text-foreground" data-unmasked>
                {valueLabel}
              </span>
            )
          )}
        </div>
      )}
      <div className="relative flex h-6 items-center">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn('h-full rounded-full transition-[width] duration-75', FILL_CLASS[accent])}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div
          className={cn(
            'pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-background shadow-sm transition-transform',
            THUMB_BORDER_CLASS[accent],
          )}
          style={{ left: `${pct}%` }}
          aria-hidden
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clampedForRange}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      {(minLabel || maxLabel) && (
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
    </div>
  );
}
