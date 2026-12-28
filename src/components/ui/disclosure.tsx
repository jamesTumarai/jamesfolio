import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

type DisclosureVariant = 'editorial' | 'subtle' | 'surface';

interface DisclosureProps {
  /** Trigger content inside <summary>. */
  title: ReactNode;
  /** Optional leading icon or badge inside <summary>. */
  icon?: ReactNode;
  /** Optional right-side metadata pill/count next to the chevron. */
  meta?: ReactNode;
  children: ReactNode;
  /** Visual style: editorial (open hairline, no boxy card), subtle (compact inline), surface (soft bordered panel). */
  variant?: DisclosureVariant;
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  className?: string;
  summaryClassName?: string;
  contentClassName?: string;
  testId?: string;
}

const WRAPPER: Record<DisclosureVariant, string> = {
  editorial: 'group/disc border-y border-border/60 transition-colors open:border-border/90',
  subtle: 'group/disc',
  surface:
    'group/disc rounded-2xl border border-border/75 bg-background/50 transition-colors open:border-border',
};

const SUMMARY: Record<DisclosureVariant, string> = {
  editorial:
    'flex cursor-pointer items-center justify-between gap-3 py-3.5 text-sm font-semibold text-foreground/90 transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
  subtle:
    'inline-flex cursor-pointer items-center gap-1.5 py-1 text-sm font-medium text-muted-foreground transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
  surface:
    'flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground transition-colors select-none hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-ring',
};

const CONTENT: Record<DisclosureVariant, string> = {
  editorial: 'pb-4 pt-1 text-sm',
  subtle: 'pt-2.5 text-sm',
  surface: 'border-t border-border/60 px-4 py-3.5 text-sm',
};

/**
 * Editorial disclosure built on native <details>/<summary> so keyboard navigation, screen readers, and tests work
 * natively, paired with global CSS ::details-content smooth open/close height & opacity transitions.
 */
export function Disclosure({
  title,
  icon,
  meta,
  children,
  variant = 'editorial',
  open,
  defaultOpen,
  onToggle,
  className,
  summaryClassName,
  contentClassName,
  testId,
}: DisclosureProps) {
  const isSubtle = variant === 'subtle';
  return (
    <details
      open={open ?? (defaultOpen ? true : undefined)}
      onToggle={
        onToggle
          ? (e) => {
              if (open === undefined || e.currentTarget.open !== open) {
                onToggle(e.currentTarget.open);
              }
            }
          : undefined
      }
      className={cn(WRAPPER[variant], className)}
      data-testid={testId}
    >
      <summary className={cn(SUMMARY[variant], summaryClassName)}>
        <span className="flex min-w-0 items-center gap-2.5">
          {icon && <span className="shrink-0 text-primary">{icon}</span>}
          <span className="min-w-0 truncate">{title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {meta}
          <ChevronDown
            className={cn(
              'shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-open/disc:rotate-180 group-open/disc:text-foreground',
              isSubtle ? 'size-3.5' : 'size-4',
            )}
            aria-hidden
          />
        </span>
      </summary>
      <div className={cn(CONTENT[variant], contentClassName)}>{children}</div>
    </details>
  );
}
