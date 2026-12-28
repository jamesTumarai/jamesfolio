import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  Compass,
  Eye,
  EyeOff,
  Languages,
  Moon,
  Palette,
  Search,
  Sun,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';
import { NAV_GROUPS } from '@/app/NavMenu';
import { ACCENTS, usePrefs, type Accent } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { startTour } from '@/features/tour/tourStore';
import { getDb, getDemoDb, getRealDb } from '@/db/dexie';
import { TickerLogo } from '@/components/TickerLogo';
import { formatOptionLabel } from '@/domain/options';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';

interface PaletteItem {
  id: string;
  group: 'pages' | 'tickers' | 'actions';
  label: string;
  sub?: string;
  keywords: string;
  icon: LucideIcon;
  run: () => void;
}

const ACCENT_NEXT: Record<Accent, Accent> = {
  emerald: 'blue',
  blue: 'violet',
  violet: 'amber',
  amber: 'rose',
  rose: 'emerald',
};

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const navigate = useNavigate();
  const { locale, setLocale, theme, setTheme, mask, setMask, accent, setAccent } = usePrefs();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [tickers, setTickers] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Global keyboard shortcuts: Ctrl/Cmd+K for palette, M for mask, T for theme
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }
      if (open && e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      const editable =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable;
      if (editable || open || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key.toLowerCase() === 'm') {
        const next = !usePrefs.getState().mask;
        usePrefs.getState().setMask(next);
        toast.info(
          usePrefs.getState().locale === 'th'
            ? next
              ? 'เปิดโหมดซ่อนตัวเลขแล้ว (กด M เพื่อสลับ)'
              : 'แสดงตัวเลขแล้ว'
            : next
              ? 'Mask mode enabled (press M to toggle)'
              : 'Numbers visible',
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  // Load distinct tickers when palette opens
  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => inputRef.current?.focus(), 20);
    let live = true;
    const loadTickers = async () => {
      try {
        let txs = await getDb().transactions.toArray();
        if (txs.length === 0) txs = await getRealDb().transactions.toArray();
        if (txs.length === 0) txs = await getDemoDb().transactions.toArray();
        const syms = [...new Set(txs.filter((t) => !t.excludedReason).map((t) => t.symbol))].sort();
        if (live) setTickers(syms);
      } catch {
        if (live) setTickers([]);
      }
    };
    void loadTickers();
    return () => {
      live = false;
    };
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const th = locale === 'th';
    const pages: PaletteItem[] = [];
    for (const g of NAV_GROUPS) {
      if (g.to) {
        pages.push({
          id: `page:${g.to}`,
          group: 'pages',
          label: th ? g.labelTh : g.labelEn,
          keywords: `${g.labelTh} ${g.labelEn} ${g.to}`,
          icon: g.icon,
          run: () => navigate(g.to!),
        });
      }
      if (g.items) {
        for (const item of g.items) {
          pages.push({
            id: `page:${item.to}`,
            group: 'pages',
            label: th ? item.labelTh : item.labelEn,
            sub: th ? item.descTh : item.descEn,
            keywords: `${item.labelTh} ${item.labelEn} ${item.descTh ?? ''} ${item.descEn ?? ''} ${item.to}`,
            icon: item.icon,
            run: () => navigate(item.to),
          });
        }
      }
    }

    const tickerItems: PaletteItem[] = tickers.map((sym) => ({
      id: `ticker:${sym}`,
      group: 'tickers',
      label: formatOptionLabel(sym, false),
      sub: th ? 'เปิดดูประวัติซื้อขาย ต้นทุน และปันผลรายตัว' : 'Open stock deep-dive drawer',
      keywords: `${sym} ${formatOptionLabel(sym, false)} stock ticker หุ้น`,
      icon: TrendingUp,
      run: () => openTickerDrawer(sym),
    }));

    const actions: PaletteItem[] = [
      {
        id: 'act:mask',
        group: 'actions',
        label: th ? (mask ? 'แสดงตัวเลขทั้งหมด' : 'เปิดโหมดซ่อนตัวเลข (แชร์หน้าจอ)') : mask ? 'Show numbers' : 'Hide numbers (Mask mode)',
        sub: th ? 'คีย์ลัด: M' : 'Shortcut: M',
        keywords: 'mask hide blur privacy ซ่อนตัวเลข แชร์',
        icon: mask ? Eye : EyeOff,
        run: () => {
          setMask(!mask);
          toast.info(th ? (!mask ? 'เปิดโหมดซ่อนตัวเลขแล้ว' : 'แสดงตัวเลขแล้ว') : !mask ? 'Mask mode ON' : 'Mask mode OFF');
        },
      },
      {
        id: 'act:theme',
        group: 'actions',
        label: th ? 'สลับธีมสว่าง / มืด' : 'Toggle Light / Dark theme',
        sub: th ? `ปัจจุบัน: ${theme}` : `Current: ${theme}`,
        keywords: 'theme dark light mode ธีม มืด สว่าง',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => {
          const next = theme === 'dark' ? 'light' : 'dark';
          setTheme(next);
          toast.info(th ? `เปลี่ยนเป็นธีม${next === 'dark' ? 'มืด' : 'สว่าง'}` : `Switched to ${next} theme`);
        },
      },
      {
        id: 'act:accent',
        group: 'actions',
        label: th ? 'เปลี่ยนสีธีมหลัก (Accent Color)' : 'Cycle Accent Color',
        sub: `${ACCENTS.join(' · ')} (${accent})`,
        keywords: 'color accent emerald blue violet amber rose สีธีม',
        icon: Palette,
        run: () => {
          const next = ACCENT_NEXT[accent];
          setAccent(next);
          toast.success(th ? `เปลี่ยนสีหลักเป็น ${next}` : `Accent switched to ${next}`);
        },
      },
      {
        id: 'act:lang',
        group: 'actions',
        label: th ? 'เปลี่ยนภาษาเป็น English (EN)' : 'Switch language to ภาษาไทย (TH)',
        keywords: 'language locale thai english ภาษา ไทย อังกฤษ',
        icon: Languages,
        run: () => setLocale(locale === 'th' ? 'en' : 'th'),
      },
      {
        id: 'act:tour',
        group: 'actions',
        label: th ? 'เริ่มพาชมแอป (Guided Tour)' : 'Start Guided Tour',
        keywords: 'tour guide help พาชม แนะนำ',
        icon: Compass,
        run: () => startTour(),
      },
    ];

    return [...pages, ...tickerItems, ...actions];
  }, [locale, tickers, mask, theme, accent, navigate, setMask, setTheme, setAccent, setLocale]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || (i.sub?.toLowerCase().includes(q) ?? false) || i.keywords.toLowerCase().includes(q),
    );
  }, [items, query]);

  const safeIdx = Math.min(activeIdx, Math.max(0, filtered.length - 1));

  const closePalette = () => {
    setQuery('');
    setActiveIdx(0);
    onOpenChange(false);
  };

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    closePalette();
    item.run();
  };

  const th = locale === 'th';

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label={th ? 'ค้นหาด่วน' : 'Quick Search'}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={closePalette}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border bg-card/95 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-2.5 border-b px-4 py-3">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    execute(filtered[safeIdx]);
                  }
                }}
                placeholder={th ? 'ค้นหาหน้า เครื่องมือ ชื่อหุ้น (เช่น NVDA) หรือคำสั่ง...' : 'Search pages, tools, tickers (e.g. NVDA), or commands...'}
                className="w-full bg-transparent text-sm outline-none! placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={closePalette}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {th ? 'ไม่พบผลลัพธ์ที่ตรงกัน' : 'No matching results'}
                </p>
              ) : (
                <div className="space-y-1">
                  {filtered.map((item, idx) => {
                    const Icon = item.icon;
                    const active = idx === safeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => execute(item)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                          active ? 'bg-primary/12 text-foreground' : 'text-foreground/85 hover:bg-muted/60',
                        )}
                      >
                        {item.group === 'tickers' ? (
                          <TickerLogo symbol={item.id.replace(/^ticker:/, '')} size="md" />
                        ) : (
                          <span
                            className={cn(
                              'flex size-8 shrink-0 items-center justify-center rounded-lg border',
                              active ? 'border-primary/30 bg-primary/15 text-primary' : 'border-border/60 bg-background/60 text-muted-foreground',
                            )}
                          >
                            <Icon className="size-4" aria-hidden />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.label}</span>
                          {item.sub && <span className="block truncate text-xs text-muted-foreground">{item.sub}</span>}
                        </span>
                        <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground uppercase">
                          {item.group === 'tickers'
                            ? th
                              ? 'หุ้น'
                              : 'Ticker'
                            : item.group === 'actions'
                              ? th
                                ? 'คำสั่ง'
                                : 'Action'
                              : th
                                ? 'หน้า'
                                : 'Page'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
              <span>{th ? '↑↓ เลือก · Enter เปิด · Esc ปิด' : '↑↓ Navigate · Enter Open · Esc Close'}</span>
              <span>{th ? 'คีย์ลัดหน้าหลัก: M ซ่อนตัวเลข' : 'Global: M toggle mask'}</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
