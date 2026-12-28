import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/cn';

interface SheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  closeLabel: string;
  className?: string;
  testId?: string;
  /** No header or padding of its own: for content that brings its own title bar and close button (the PDF viewer). */
  bare?: boolean;
}

/** Side sheet on wide screens, bottom sheet on phones (spec §8 detail sheet, §10.4 BottomSheet). */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  closeLabel,
  className,
  testId,
  bare,
}: SheetProps) {
  const desktop = useMediaQuery('(min-width: 768px)');
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs"
              />
            </RadixDialog.Overlay>
            <RadixDialog.Content asChild forceMount data-testid={testId}>
              <motion.div
                initial={desktop ? { x: '100%', opacity: 0.6 } : { y: '100%', opacity: 0.8 }}
                animate={desktop ? { x: 0, opacity: 1 } : { y: 0, opacity: 1 }}
                exit={desktop ? { x: '100%', opacity: 0.4 } : { y: '100%', opacity: 0.6 }}
                transition={{ type: 'spring', stiffness: 390, damping: 36, mass: 0.9 }}
                className={cn(
                  'fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border border-border/80 bg-card/95 shadow-2xl backdrop-blur-xl',
                  'md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[min(640px,100vw)] md:rounded-none md:rounded-l-2xl',
                  className,
                )}
              >
                {bare ? (
                  <>
                    <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
                    <RadixDialog.Description className="sr-only">{description ?? title}</RadixDialog.Description>
                  </>
                ) : (
                  <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
                    <div className="min-w-0">
                      <RadixDialog.Title className="text-lg font-semibold">{title}</RadixDialog.Title>
                      {description ? (
                        <RadixDialog.Description className="text-sm text-muted-foreground">
                          {description}
                        </RadixDialog.Description>
                      ) : (
                        <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
                      )}
                    </div>
                    <RadixDialog.Close
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      aria-label={closeLabel}
                    >
                      <X className="size-5" aria-hidden />
                    </RadixDialog.Close>
                  </div>
                )}
                <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', !bare && 'px-4 py-4')}>
                  {children}
                </div>
              </motion.div>
            </RadixDialog.Content>
          </RadixDialog.Portal>
        )}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}
