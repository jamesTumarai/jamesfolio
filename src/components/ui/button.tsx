import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-primary text-primary-foreground hover:brightness-105 active:scale-[0.97]',
  secondary:
    'border border-border bg-card text-foreground hover:border-foreground/20 hover:bg-muted/70 active:scale-[0.97]',
  ghost: 'hover:bg-muted/80 active:scale-[0.96]',
  danger:
    'bg-danger text-danger-foreground hover:brightness-105 active:scale-[0.97]',
};
const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm pointer-coarse:h-11',
  md: 'h-11 px-4.5',
  lg: 'h-12 px-6 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex min-w-11 items-center justify-center gap-2 rounded-2xl font-semibold transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  );
});
