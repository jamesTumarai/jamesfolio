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
}

const FILL_CLASS = {
  primary: 'bg-primary',
  positive: 'bg-positive',
  negative: 'bg-negative',
};

/** Matte editorial range slider with smooth filled track and precision hit target. */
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
}: SliderProps) {
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || valueLabel) && (
        <div className="flex items-baseline justify-between gap-2 text-xs">
          {label && <span className="font-medium text-muted-foreground">{label}</span>}
          {valueLabel && (
            <span className="num font-bold text-foreground" data-unmasked>
              {valueLabel}
            </span>
          )}
        </div>
      )}
      <div className="relative flex h-6 items-center">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className={cn('h-full rounded-full transition-[width] duration-75', FILL_CLASS[accent])} style={{ width: `${pct}%` }} />
        </div>
        <div
          className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background shadow-sm transition-transform"
          style={{ left: `${pct}%` }}
          aria-hidden
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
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
