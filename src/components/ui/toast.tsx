import { create } from 'zustand';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: { label: string; onClick: () => void };
}

interface ToastStore {
  items: ToastItem[];
  push: (message: string, tone?: ToastTone, action?: ToastItem['action'], ms?: number) => string;
  dismiss: (id: string) => void;
}

let seq = 0;

export const useToastStore = create<ToastStore>((set) => ({
  items: [],
  push: (message, tone = 'info', action, ms = 3600) => {
    const id = `t_${++seq}`;
    set((s) => ({ items: [...s.items.slice(-3), { id, message, tone, action }] }));
    if (ms > 0) {
      window.setTimeout(() => {
        set((s) => ({ items: s.items.filter((i) => i.id !== id) }));
      }, ms);
    }
    return id;
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

export const toast = {
  success: (msg: string, action?: ToastItem['action']) => useToastStore.getState().push(msg, 'success', action),
  info: (msg: string, action?: ToastItem['action']) => useToastStore.getState().push(msg, 'info', action),
  error: (msg: string, action?: ToastItem['action']) => useToastStore.getState().push(msg, 'error', action, 5000),
};

const ICON = {
  success: CheckCircle2,
  info: Info,
  error: AlertCircle,
};

const TONE_CLS: Record<ToastTone, string> = {
  success: 'border-positive/35 bg-card/95 text-foreground',
  info: 'border-primary/30 bg-card/95 text-foreground',
  error: 'border-danger/40 bg-card/95 text-foreground',
};

const ICON_CLS: Record<ToastTone, string> = {
  success: 'text-positive',
  info: 'text-primary',
  error: 'text-danger',
};

export function ToastViewport() {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      className="pointer-events-none fixed top-16 right-4 left-4 z-50 flex flex-col items-center gap-2 sm:left-auto sm:items-end"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const Icon = ICON[item.tone];
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm shadow-xl backdrop-blur-md',
                TONE_CLS[item.tone],
              )}
              role="status"
            >
              <Icon className={cn('size-4 shrink-0', ICON_CLS[item.tone])} aria-hidden />
              <span className="min-w-0 flex-1">{item.message}</span>
              {item.action && (
                <button
                  type="button"
                  onClick={() => {
                    item.action?.onClick();
                    dismiss(item.id);
                  }}
                  className="shrink-0 rounded-lg bg-primary/12 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/20"
                >
                  {item.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label="Close"
                onClick={() => dismiss(item.id)}
                className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
