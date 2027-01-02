import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Briefcase,
  Calculator,
  CalendarDays,
  Camera,
  ChevronDown,
  Eye,
  FileUp,
  Globe,
  Landmark,
  Layers,
  LayoutDashboard,
  ListChecks,
  Newspaper,
  PenLine,
  Scale,
  Settings,
  Sparkles,
  Table2,
  Target,
  Umbrella,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { usePrefs } from './prefs';
import { prefetchRoute } from './routeLoaders';

export interface NavItem {
  to: string;
  key: string;
  icon: LucideIcon;
  labelTh: string;
  labelEn: string;
  descTh?: string;
  descEn?: string;
  isNew?: boolean;
}

export interface NavGroup {
  id: string;
  icon: LucideIcon;
  labelTh: string;
  labelEn: string;
  /** If set, clicking goes directly to this route (no dropdown). */
  to?: string;
  items?: NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'dashboard',
    to: '/',
    icon: LayoutDashboard,
    labelTh: 'ภาพรวม',
    labelEn: 'Overview',
  },
  {
    id: 'portfolio',
    icon: Briefcase,
    labelTh: 'พอร์ต & เอกสาร',
    labelEn: 'Portfolio',
    items: [
      {
        to: '/holdings',
        key: 'holdings',
        icon: Layers,
        labelTh: 'พอร์ตหุ้นปัจจุบัน (Holdings)',
        labelEn: 'Holdings Matrix',
        descTh: 'ตารางหุ้นที่ถือ ต้นทุน กำไร และสัดส่วน',
        descEn: 'Positions, avg cost, P&L & weight',
        isNew: true,
      },
      {
        to: '/import',
        key: 'import',
        icon: FileUp,
        labelTh: 'นำเข้าเอกสาร Dime!',
        labelEn: 'Import Dime! PDFs',
        descTh: 'PDF, .mbox และ .eml จาก Dime!',
        descEn: 'Dime! PDFs, .mbox & .eml',
      },
      {
        to: '/tools/manual',
        key: 'manual',
        icon: PenLine,
        labelTh: 'บันทึกรายการเอง / นำเข้า CSV',
        labelEn: 'Manual Entry & CSV',
        descTh: 'เพิ่มรายการซื้อขายหรือดึง CSV โบรกอื่น',
        descEn: 'Add trades manually or import CSV',
        isNew: true,
      },
      {
        to: '/transactions',
        key: 'transactions',
        icon: Table2,
        labelTh: 'รายการซื้อขาย',
        labelEn: 'Transactions',
        descTh: 'ตารางรายการ กรอง และส่งออก',
        descEn: 'Ledger table, filters & export',
      },
      {
        to: '/review',
        key: 'review',
        icon: ListChecks,
        labelTh: 'ตรวจทานเอกสาร',
        labelEn: 'Review',
        descTh: 'ตรวจใบซ้ำ ใบยกเลิก และจุดผิดพลาด',
        descEn: 'Duplicates, cancellations & checks',
      },
      {
        to: '/dividends',
        key: 'dividends',
        icon: CalendarDays,
        labelTh: 'ปฏิทินปันผล',
        labelEn: 'Dividend Calendar',
        descTh: 'สรุปปันผลรายเดือน & Yield on Cost',
        descEn: 'Monthly payouts & Yield on Cost',
      },
      {
        to: '/networth',
        key: 'networth',
        icon: Wallet,
        labelTh: 'ความมั่งคั่งสุทธิ (Net Worth)',
        labelEn: 'Net Worth Tracker',
        descTh: 'รวมพอร์ตหุ้น + เงินสด ทอง กองทุน หนี้สิน',
        descEn: 'Stocks + cash, gold, funds & liabilities',
        isNew: true,
      },
      {
        to: '/tools/watchlist',
        key: 'watchlist',
        icon: Eye,
        labelTh: 'Watchlist & โซนเข้าซื้อ',
        labelEn: 'Watchlist & Targets',
        descTh: 'จดหุ้นที่เล็งไว้พร้อมราคาเป้าหมาย',
        descEn: 'Target entry prices & investment notes',
        isNew: true,
      },
    ],
  },
  {
    id: 'tools',
    icon: Sparkles,
    labelTh: 'เครื่องมือวางแผน',
    labelEn: 'Insights & Tools',
    items: [
      {
        to: '/tools/rebalance',
        key: 'rebalance',
        icon: Scale,
        labelTh: 'ปรับสมดุลพอร์ต DCA',
        labelEn: 'DCA Rebalancer',
        descTh: 'คำนวณยอดซื้อรายตัวให้ตรงสัดส่วนเป้า',
        descEn: 'Target allocation & buy calculator',
      },
      {
        to: '/tools/simulator',
        key: 'simulator',
        icon: Calculator,
        labelTh: 'จำลองการขาย & ภาษี',
        labelEn: 'Sell & Tax Simulator',
        descTh: 'เทียบกำไร FIFO vs ถัวเฉลี่ยก่อนขายจริง',
        descEn: 'What-if gain & Thai tax estimate',
      },
      {
        to: '/tools/insurance',
        key: 'insurance',
        icon: Umbrella,
        labelTh: 'ประกันพอร์ตด้วย Put',
        labelEn: 'Portfolio Insurance',
        descTh: 'ดูว่าถ้าหุ้นลง พอร์ตเหลือเท่าไรเมื่อมี put',
        descEn: 'What a put saves if the stock falls',
        isNew: true,
      },
      {
        to: '/tools/risk',
        key: 'risk',
        icon: Activity,
        labelTh: 'ตรวจเสี่ยง · ค่าเงิน & วิกฤต',
        labelEn: 'Risk X-Ray & Stress Test',
        descTh: 'จำลองค่าเงินบาทและภาวะตลาดปรับฐาน',
        descEn: 'Health score, FX sensitivity & drawdowns',
        isNew: true,
      },
      {
        to: '/tools/digest',
        key: 'digest',
        icon: Newspaper,
        labelTh: 'สรุปรายเดือน (Digest)',
        labelEn: 'Monthly Digest',
        descTh: 'สรุปพอร์ตรายเดือนอัตโนมัติแบบภาษาคน',
        descEn: 'Automated monthly investing report',
        isNew: true,
      },
      {
        to: '/tools/goals',
        key: 'goals',
        icon: Target,
        labelTh: 'เป้าหมาย & ดอกเบี้ยทบต้น',
        labelEn: 'Goals & Compounding',
        descTh: 'ติดตามเป้าหมายและจำลองการเติบโต',
        descEn: 'Wealth milestones & growth curve',
      },
      {
        to: '/tools/recap',
        key: 'recap',
        icon: Camera,
        labelTh: 'การ์ดแชร์พอร์ต',
        labelEn: 'Portfolio Recap Card',
        descTh: 'สร้างภาพสรุปพอร์ตสวย ๆ ดาวน์โหลด PNG',
        descEn: 'Shareable visual card (hide amounts)',
      },
    ],
  },
  {
    id: 'tax-lab',
    icon: Landmark,
    labelTh: 'ภาษี & ตลาด',
    labelEn: 'Tax & Lab',
    items: [
      {
        to: '/tax',
        key: 'tax',
        icon: Landmark,
        labelTh: 'ประมาณการภาษีไทย',
        labelEn: 'Thai Tax Estimator',
        descTh: 'กฎภาษีต่างประเทศ 2567–2569 และวางแผนโอนกลับ',
        descEn: '2024–2026 rules & remittance planner',
      },
      {
        to: '/experimental',
        key: 'experimental',
        icon: Globe,
        labelTh: 'ราคาตลาด (ทดลอง)',
        labelEn: 'Live Prices (Lab)',
        descTh: 'ดึงราคารายสัปดาห์ (Opt-in API Key)',
        descEn: 'Opt-in weekly market prices',
      },
    ],
  },
  {
    id: 'settings',
    to: '/settings',
    icon: Settings,
    labelTh: 'ตั้งค่า',
    labelEn: 'Settings',
  },
];

interface NavMenuProps {
  importing: boolean;
  toDecide: number;
  onDemo: (key: string) => boolean;
  demoChip: string;
  importingLabel: string;
}

function isGroupActive(group: NavGroup, pathname: string): boolean {
  if (group.to === '/') return pathname === '/';
  if (group.to) return pathname.startsWith(group.to);
  return group.items?.some((item) => pathname === item.to || pathname.startsWith(`${item.to}/`)) ?? false;
}

/**
 * Desktop grouped dropdown navigation styled after sleek dark-pill category dropdowns.
 * Supports hover-intent, click toggle, Escape dismiss, and keyboard navigation.
 */
export function DesktopNav({ importing, toDecide, onDemo, demoChip, importingLabel }: NavMenuProps) {
  const locale = usePrefs((s) => s.locale);
  const { pathname } = useLocation();
  const [openState, setOpenState] = useState<{ id: string; path: string } | null>(null);
  const openId = openState?.path === pathname ? openState.id : null;
  const setOpenId = (next: string | null | ((cur: string | null) => string | null)) => {
    setOpenState((prev) => {
      const cur = prev?.path === pathname ? prev.id : null;
      const resolved = typeof next === 'function' ? next(cur) : next;
      return resolved ? { id: resolved, path: pathname } : null;
    });
  };
  const closeTimer = useRef<number | null>(null);
  const hoverOpenedAt = useRef<number>(0);
  const navRef = useRef<HTMLElement>(null);

  const label = (g: { labelTh: string; labelEn: string }) => (locale === 'th' ? g.labelTh : g.labelEn);

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpenState(null), 150);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenState(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenState(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return (
    <nav
      ref={navRef}
      aria-label={locale === 'th' ? 'เมนูหลัก' : 'Main navigation'}
      className="relative ml-2 hidden shrink-0 items-center gap-0.5 lg:flex xl:ml-3 xl:gap-1"
    >
      {NAV_GROUPS.map((group) => {
        const active = isGroupActive(group, pathname);
        const isOpen = openId === group.id;
        const GroupIcon = group.icon;
        const groupHasReviewBadge = group.id === 'portfolio' && toDecide > 0;

        if (group.to) {
          if (importing) {
            return (
              <span
                key={group.id}
                role="link"
                aria-disabled="true"
                title={importingLabel}
                className="flex h-10 cursor-not-allowed items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[13px] text-muted-foreground/60 xl:gap-2 xl:px-3.5 xl:text-sm"
              >
                <GroupIcon className="size-4" aria-hidden />
                {label(group)}
              </span>
            );
          }
          return (
            <NavLink
              key={group.id}
              to={group.to}
              end={group.to === '/'}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse') return;
                setOpenId(null);
                prefetchRoute(group.to!);
              }}
              className={({ isActive }) =>
                cn(
                  'relative flex h-10 items-center gap-1.5 whitespace-nowrap rounded-2xl px-2.5 text-[13px] font-semibold transition-colors duration-150 xl:gap-2 xl:px-3.5 xl:text-sm',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-2xl border border-foreground/20 bg-card shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    <GroupIcon className={cn('size-4 transition-colors', isActive && 'text-primary')} aria-hidden />
                    {label(group)}
                  </span>
                </>
              )}
            </NavLink>
          );
        }

        return (
          <div
            key={group.id}
            className="relative"
            onPointerEnter={(e) => {
              if (importing || e.pointerType !== 'mouse') return;
              cancelClose();
              if (openId !== group.id) {
                hoverOpenedAt.current = performance.now();
                setOpenId(group.id);
              }
              group.items?.forEach((i) => prefetchRoute(i.to));
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'mouse') return;
              scheduleClose();
            }}
          >
            <button
              type="button"
              disabled={importing}
              aria-expanded={isOpen}
              aria-haspopup="menu"
              onClick={() => {
                // Avoid closing a menu that was just opened by mouse hover right before clicking.
                if (isOpen && performance.now() - hoverOpenedAt.current < 350) return;
                group.items?.forEach((i) => prefetchRoute(i.to));
                setOpenId((cur) => (cur === group.id ? null : group.id));
              }}
              className={cn(
                'relative flex h-10 items-center gap-1.5 whitespace-nowrap rounded-2xl px-2.5 text-[13px] font-semibold transition-colors duration-150 xl:px-3.5 xl:text-sm',
                importing && 'cursor-not-allowed opacity-60',
                isOpen || active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              data-testid={`nav-group-${group.id}`}
            >
              {(active || isOpen) && (
                <motion.span
                  layoutId={active ? 'nav-active-pill' : undefined}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className={cn(
                    'absolute inset-0 rounded-2xl border shadow-sm',
                    isOpen ? 'border-primary/40 bg-card' : 'border-foreground/20 bg-card',
                  )}
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                <GroupIcon className={cn('size-4 transition-colors', (active || isOpen) && 'text-primary')} aria-hidden />
                <span>{label(group)}</span>
                {groupHasReviewBadge && (
                  <span
                    className="num ml-0.5 rounded-full bg-danger px-1.5 text-[11px] leading-4 font-semibold text-danger-foreground"
                    data-unmasked
                  >
                    {toDecide}
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    'size-3.5 text-muted-foreground transition-transform duration-200',
                    isOpen && 'rotate-180 text-primary',
                  )}
                  aria-hidden
                />
              </span>
            </button>

            <AnimatePresence>
              {isOpen && group.items && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  onPointerEnter={cancelClose}
                  onPointerLeave={scheduleClose}
                  className="absolute top-full left-0 z-50 mt-2 min-w-[280px] origin-top-left rounded-3xl border border-border/80 bg-card/95 p-2 shadow-2xl ring-1 ring-black/5 backdrop-blur-xl dark:ring-white/5"
                >
                  <div className="flex flex-col gap-0.5">
                    {group.items.map((item) => {
                      const ItemIcon = item.icon;
                      const itemDesc = locale === 'th' ? item.descTh : item.descEn;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          role="menuitem"
                          onPointerEnter={() => prefetchRoute(item.to)}
                          onClick={() => setOpenId(null)}
                          className={({ isActive }) =>
                            cn(
                              'group flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150',
                              isActive
                                ? 'bg-primary/12 text-foreground'
                                : 'text-foreground/90 hover:bg-muted/80 hover:text-foreground',
                            )
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <span
                                className={cn(
                                  'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
                                  isActive
                                    ? 'border-primary/30 bg-primary/15 text-primary'
                                    : 'border-border/60 bg-background/60 text-muted-foreground group-hover:border-primary/25 group-hover:text-primary',
                                )}
                              >
                                <ItemIcon className="size-4" aria-hidden />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5 text-sm font-medium">
                                  <span className="truncate">{label(item)}</span>
                                  {item.isNew && (
                                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary">
                                      {locale === 'th' ? 'ใหม่' : 'NEW'}
                                    </span>
                                  )}
                                  {onDemo(item.key) && (
                                    <span className="rounded-full bg-warn/30 px-1.5 text-[10px] leading-4 font-medium text-foreground/80">
                                      {demoChip}
                                    </span>
                                  )}
                                  {item.key === 'review' && toDecide > 0 && (
                                    <span
                                      className="num rounded-full bg-danger px-1.5 text-[11px] leading-4 font-semibold text-danger-foreground"
                                      data-unmasked
                                    >
                                      {toDecide}
                                    </span>
                                  )}
                                </span>
                                {itemDesc && (
                                  <span className="mt-0.5 block text-xs text-muted-foreground">{itemDesc}</span>
                                )}
                              </span>
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </nav>
  );
}

/**
 * Thumb-friendly Mobile Bottom Navigation Bar with animated upward popover menu for grouped categories.
 */
export function MobileBottomNav({ importing, toDecide, onDemo, demoChip }: NavMenuProps) {
  const locale = usePrefs((s) => s.locale);
  const { pathname } = useLocation();
  const [openState, setOpenState] = useState<{ id: string; path: string } | null>(null);
  const openId = openState?.path === pathname ? openState.id : null;
  const setOpenId = (next: string | null | ((cur: string | null) => string | null)) => {
    setOpenState((prev) => {
      const cur = prev?.path === pathname ? prev.id : null;
      const resolved = typeof next === 'function' ? next(cur) : next;
      return resolved ? { id: resolved, path: pathname } : null;
    });
  };

  const activeGroup = NAV_GROUPS.find((g) => g.id === openId);
  const label = (g: { labelTh: string; labelEn: string }) => (locale === 'th' ? g.labelTh : g.labelEn);

  return (
    <div className="lg:hidden">
      <AnimatePresence>
        {activeGroup?.items && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpenId(null)}
              className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed right-3 bottom-20 left-3 z-50 rounded-2xl border bg-card/95 p-2.5 shadow-2xl backdrop-blur-xl"
            >
              <p className="px-3 pt-1 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {label(activeGroup)}
              </p>
              <div className="flex flex-col gap-1">
                {activeGroup.items.map((item) => {
                  const Icon = item.icon;
                  const desc = locale === 'th' ? item.descTh : item.descEn;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setOpenId(null)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors',
                          isActive ? 'bg-primary/12 text-foreground' : 'hover:bg-muted',
                        )
                      }
                    >
                      <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          {label(item)}
                          {item.isNew && (
                            <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary">
                              {locale === 'th' ? 'ใหม่' : 'NEW'}
                            </span>
                          )}
                          {onDemo(item.key) && (
                            <span className="rounded-full bg-warn/30 px-1.5 text-[10px] leading-4 font-medium">
                              {demoChip}
                            </span>
                          )}
                        </span>
                        {desc && <span className="block text-xs text-muted-foreground">{desc}</span>}
                      </span>
                      {item.key === 'review' && toDecide > 0 && (
                        <span
                          className="num rounded-full bg-danger px-2 py-0.5 text-xs font-semibold text-danger-foreground"
                          data-unmasked
                        >
                          {toDecide}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <nav
        aria-label={locale === 'th' ? 'แถบนำทางด้านล่าง' : 'Bottom navigation'}
        className="fixed right-0 bottom-0 left-0 z-40 border-t bg-background/90 px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] backdrop-blur-xl"
      >
        <div className="grid grid-cols-5 gap-0.5">
          {NAV_GROUPS.map((group) => {
            const Icon = group.icon;
            const active = isGroupActive(group, pathname);
            const isOpen = openId === group.id;
            const shortLabel =
              locale === 'th'
                ? group.id === 'portfolio'
                  ? 'พอร์ต'
                  : group.id === 'tools'
                    ? 'เครื่องมือ'
                    : group.id === 'tax-lab'
                      ? 'ภาษี'
                      : group.labelTh
                : group.id === 'tools'
                  ? 'Tools'
                  : group.id === 'tax-lab'
                    ? 'Tax'
                    : group.labelEn;

            if (group.to) {
              return (
                <NavLink
                  key={group.id}
                  to={group.to}
                  end={group.to === '/'}
                  onClick={() => setOpenId(null)}
                  className={cn(
                    'relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors',
                    active ? 'text-primary' : 'text-muted-foreground',
                    importing && 'pointer-events-none opacity-50',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-x-2 inset-y-0.5 rounded-xl bg-primary/10"
                    />
                  )}
                  <Icon className="relative z-10 size-5" aria-hidden />
                  <span className="relative z-10 truncate">{shortLabel}</span>
                </NavLink>
              );
            }

            return (
              <button
                key={group.id}
                type="button"
                disabled={importing}
                onClick={() => setOpenId((cur) => (cur === group.id ? null : group.id))}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors',
                  active || isOpen ? 'text-primary' : 'text-muted-foreground',
                  importing && 'opacity-50',
                )}
              >
                {(active || isOpen) && (
                  <motion.span
                    layoutId={active ? 'mobile-nav-pill' : undefined}
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-x-2 inset-y-0.5 rounded-xl bg-primary/10"
                  />
                )}
                <Icon className="relative z-10 size-5" aria-hidden />
                <span className="relative z-10 truncate">{shortLabel}</span>
                {group.id === 'portfolio' && toDecide > 0 && (
                  <span className="absolute top-1 right-3 z-10 size-2 rounded-full bg-danger" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
