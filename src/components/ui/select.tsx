import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface CustomSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  options?: readonly SelectOption[];
  children?: ReactNode;
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void;
  onValueChange?: (value: string) => void;
  className?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'data-testid'?: string;
  placeholder?: string;
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

function extractOptions(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)) return;
    if (child.type === 'option') {
      const label = textOf(child.props.children).trim();
      const value = child.props.value !== undefined ? String(child.props.value) : label;
      out.push({ value, label, disabled: child.props.disabled });
    } else if (child.props.children) {
      out.push(...extractOptions(child.props.children));
    }
  });
  return out;
}

/**
 * Custom animated dropdown select that replaces boxy OS-native <select> menus.
 * Renders in a frosted glass portal with smooth spring motion, keyboard navigation, and checkmark state.
 */
export function CustomSelect({
  value,
  defaultValue,
  options: optionsProp,
  children,
  onChange,
  onValueChange,
  className,
  disabled,
  id,
  name,
  placeholder,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'data-testid': testId,
}: CustomSelectProps) {
  const options = useMemo(
    () => (optionsProp ? [...optionsProp] : extractOptions(children)),
    [optionsProp, children],
  );
  const [internal, setInternal] = useState(() => String(defaultValue ?? options[0]?.value ?? ''));
  const current = value !== undefined ? String(value) : internal;
  const selected = options.find((o) => o.value === current) ?? options[0];

  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; flipUp: boolean } | null>(null);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(288, options.length * 40 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estHeight + 16 && rect.top > estHeight;
    const minWidth = Math.max(rect.width, 168);
    const maxLeft = Math.max(12, window.innerWidth - minWidth - 12);
    setPos({
      top: flipUp ? rect.top - 8 : rect.bottom + 8,
      left: Math.min(Math.max(12, rect.left), maxLeft),
      minWidth,
      flipUp,
    });
  };

  const selectOption = (val: string) => {
    if (value === undefined) setInternal(val);
    setOpen(false);
    onValueChange?.(val);
    if (onChange) {
      const synthetic = {
        target: { value: val, name: name ?? '' },
        currentTarget: { value: val, name: name ?? '' },
      } as unknown as ChangeEvent<HTMLSelectElement>;
      onChange(synthetic);
    }
    triggerRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(options.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const opt = options[activeIdx];
        if (opt && !opt.disabled) selectOption(opt.value);
      }
    };
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeIdx, options]);

  const toggle = () => {
    if (disabled) return;
    if (!open) {
      const idx = Math.max(
        0,
        options.findIndex((o) => o.value === current),
      );
      setActiveIdx(idx);
    }
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        data-testid={testId}
        onClick={toggle}
        className={cn(
          'inline-flex h-10 items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-card/85 px-3.5 text-left text-sm font-medium text-foreground shadow-xs backdrop-blur-sm transition-all duration-150',
          'hover:border-foreground/25 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          'active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50',
          open && 'border-primary/60 ring-2 ring-primary/20',
          className,
        )}
      >
        <span className="min-w-0 truncate">{selected?.label ?? placeholder ?? ''}</span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform duration-200',
            open && 'rotate-180 text-primary',
          )}
          aria-hidden
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.div
                ref={menuRef}
                role="listbox"
                initial={{ opacity: 0, y: pos.flipUp ? 6 : -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.flipUp ? 4 : -4, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'fixed',
                  top: pos.top,
                  left: pos.left,
                  minWidth: pos.minWidth,
                  maxWidth: 'min(92vw, 360px)',
                  transform: pos.flipUp ? 'translateY(-100%)' : undefined,
                  transformOrigin: pos.flipUp ? 'bottom left' : 'top left',
                }}
                className="z-[90] max-h-72 overflow-y-auto rounded-2xl border border-border/80 bg-card/95 p-1.5 shadow-2xl ring-1 ring-black/10 backdrop-blur-xl dark:ring-white/10"
              >
                <div className="flex flex-col gap-0.5">
                  {options.map((opt, idx) => {
                    const isSelected = opt.value === current;
                    const isHighlighted = idx === activeIdx;
                    return (
                      <button
                        key={`${opt.value}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => !opt.disabled && selectOption(opt.value)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors duration-100',
                          isSelected
                            ? 'bg-primary/14 font-semibold text-primary'
                            : isHighlighted
                              ? 'bg-muted/90 text-foreground'
                              : 'text-foreground/90 hover:bg-muted/75',
                          opt.disabled && 'pointer-events-none opacity-45',
                        )}
                      >
                        <span className="min-w-0 truncate">{opt.label}</span>
                        {isSelected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
