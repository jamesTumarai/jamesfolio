import { useId, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/cn';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  testId?: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
  size?: 'sm' | 'md';
  tone?: 'card' | 'primary';
}

/**
 * Spring-animated segmented control with Framer Motion shared layoutId sliding pill.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  size = 'md',
  tone = 'card',
}: SegmentedControlProps<T>) {
  const pillId = useId();

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border/60 bg-muted/80 p-1',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            data-testid={opt.testId}
            onClick={() => onChange(opt.value)}
            className={cn(
              'relative inline-flex select-none items-center justify-center gap-1.5 rounded-lg whitespace-nowrap transition-colors duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'min-h-9 pointer-coarse:min-h-11 px-3 text-sm',
              active
                ? tone === 'primary'
                  ? 'font-semibold text-primary-foreground'
                  : 'font-semibold text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className={cn(
                  'absolute inset-0 rounded-lg shadow-xs',
                  tone === 'primary' ? 'bg-primary' : 'border border-border/75 bg-card',
                )}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
