import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { motion, useScroll, useSpring } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  Compass,
  Eye,
  EyeOff,
  LockKeyhole,
  Moon,
  Search,
  Sun,
  Monitor,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePrefs, type Theme } from './prefs';
import { initPwa } from './pwa';
import { UpdatePrompt } from './UpdatePrompt';
import { OfflinePill } from './OfflinePill';
import { useRouteChrome } from './useRouteChrome';
import { useDecideCount } from '@/features/review/useDecideCount';
import { useImportState } from './useHasDocuments';
import { useImportBusy } from '@/features/import/importBusy';
import { NEEDS_DOCUMENTS, pageReady } from './NeedsDocuments';
import { lockNow, useVault } from './vaultState';
import { DemoStrip } from './DemoStrip';
import { PerfJobPill } from '@/features/experimental/PerfJobPill';
import { setDemoActive } from '@/db/dexie';
import { prefetchWhenIdle } from './routeLoaders';
import { startTour, startTourOnFirstVisit, useTour } from '@/features/tour/tourStore';
import { DesktopNav, MobileBottomNav } from './NavMenu';
import { CommandPalette } from '@/components/CommandPalette';
import { TickerDrawer } from '@/components/TickerDrawer';
import { GlobalDropOverlay } from '@/components/GlobalDropOverlay';
import { ToastViewport } from '@/components/ui/toast';

// Loaded on first use: most visits never open the tour.
const TourOverlay = lazy(() => import('@/features/tour/TourOverlay'));

const NEXT_THEME: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
const THEME_ICON = { system: Monitor, light: Sun, dark: Moon };

export function Layout() {
  const { t } = useTranslation();
  const { theme, setTheme, locale, setLocale, mask, setMask } = usePrefs();
  const vaultOn = useVault((v) => v.enabled);
  const [update, setUpdate] = useState<(() => Promise<void>) | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll();
  const scrollScaleX = useSpring(scrollYProgress, { stiffness: 260, damping: 32, restDelta: 0.001 });
  useRouteChrome(mainRef);
  useEffect(() => initPwa((fn) => setUpdate(() => fn)), []);
  // Fetch the main pages' code ahead of time, so the first tap on a tab doesn't wait for the network (phones have no
  // hover, so this matters most there).
  useEffect(() => prefetchWhenIdle(), []);
  const ThemeIcon = THEME_ICON[theme];
  const toDecide = useDecideCount();
  const imports = useImportState();
  const importing = useImportBusy((s) => s.busy);
  const touring = useTour((s) => s.active);
  // Tour (user feedback): a page that needs documents opens before any import, on the demo database. Decided here,
  // before the page renders, so every getDb() in it reads the demo data; the key below remounts the page on a switch.
  const { pathname } = useLocation();
  const segments = pathname.split('/').filter(Boolean);
  const routeKey = segments[0] === 'tools' ? (segments[1] ?? '') : (segments[0] ?? '');
  const onDemo = (key: string) => NEEDS_DOCUMENTS.has(key) && pageReady(key, imports) === false;
  const demo = !importing && onDemo(routeKey);
  setDemoActive(demo);
  // Once the import count is known: a first-time visitor gets the tour straight away.
  const known = imports !== undefined;
  const hasDocuments = !!imports?.documents;
  useEffect(() => {
    if (known && !importing) startTourOnFirstVisit(hasDocuments, routeKey);
    // Only on arrival: later page changes never start it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);

  return (
    <div className="relative flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-card focus:p-2 focus:ring-2 focus:ring-ring focus:outline-none"
      >
        {t('app.skip')}
      </a>
      <header className="sticky top-0 z-30 border-b border-border/75 bg-background/90 backdrop-blur-md">
        <motion.div
          style={{ scaleX: scrollScaleX }}
          className="pointer-events-none absolute top-0 right-0 left-0 h-[2px] origin-left bg-primary/80"
        />
        <div className="mx-auto flex h-15 max-w-[1440px] items-center gap-3 px-4 max-sm:gap-2">
          {importing ? (
            <span
              className="flex shrink-0 cursor-not-allowed items-center gap-2.5 font-extrabold tracking-tight opacity-60"
              aria-disabled="true"
              title={t('nav.importing')}
            >
              <img src={`${import.meta.env.BASE_URL}icons/logo.svg`} alt="" width={28} height={28} className="rounded-lg shadow-xs ring-1 ring-border/60" />
              <span className="text-[17px]">{t('app.name')}</span>
            </span>
          ) : (
            <NavLink to="/" className="group flex shrink-0 items-center gap-2.5 font-extrabold tracking-tight">
              <img
                src={`${import.meta.env.BASE_URL}icons/logo.svg`}
                alt=""
                width={28}
                height={28}
                className="rounded-lg shadow-xs ring-1 ring-border/60 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-108 group-hover:-rotate-3"
              />
              <span className="text-[17px] font-extrabold tracking-tight text-foreground">{t('app.name')}</span>
            </NavLink>
          )}

          {/* Unified single-row desktop navigation */}
          <DesktopNav
            importing={importing}
            toDecide={toDecide}
            onDemo={onDemo}
            demoChip={t('demo.chip')}
            importingLabel={t('nav.importing')}
          />

          {/* Compact utility actions on the right */}
          <div className="ml-auto flex shrink-0 items-center gap-1 max-sm:-mr-1 max-sm:gap-0 max-sm:[&>*]:min-w-9 max-sm:[&>*]:px-2! pointer-coarse:max-sm:[&>*]:min-w-10">
            {!importing && (
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label={locale === 'th' ? 'ค้นหาด่วน' : 'Quick Search'}
                title={locale === 'th' ? 'ค้นหาด่วน' : 'Quick Search'}
                data-testid="cmd-palette-trigger"
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-2.5 text-xs text-muted-foreground transition hover:border-foreground/25 hover:text-foreground sm:px-3"
              >
                <Search className="size-3.5" aria-hidden />
                <span className="hidden xl:inline">{locale === 'th' ? 'ค้นหาหุ้น / เครื่องมือ...' : 'Search...'}</span>
              </button>
            )}
            {!importing && (
              <Button
                variant="ghost"
                size="sm"
                onClick={startTour}
                aria-label={t('tour.start')}
                title={t('tour.start')}
                data-testid="tour-start"
                className="min-w-9 px-2.5"
              >
                <Compass className="size-4" aria-hidden />
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('mask.label')}
              aria-pressed={mask}
              title={t('mask.label')}
              onClick={() => setMask(!mask)}
              data-testid="mask-toggle"
              className="min-w-9 px-2.5"
            >
              {mask ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </Button>
            {vaultOn && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('vault.lockLabel')}
                title={t('vault.lockLabel')}
                disabled={importing}
                onClick={lockNow}
                data-testid="vault-lock"
                className="min-w-9 px-2.5"
              >
                <LockKeyhole className="size-4" aria-hidden />
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              aria-label={t(`theme.next.${NEXT_THEME[theme]}`)}
              title={t(`theme.next.${NEXT_THEME[theme]}`)}
              onClick={() => setTheme(NEXT_THEME[theme])}
              className="min-w-9 px-2.5"
            >
              <ThemeIcon className="size-4" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`TH / EN · ${t('lang.label')}`}
              title={t('lang.label')}
              onClick={() => setLocale(locale === 'th' ? 'en' : 'th')}
              data-testid="lang-toggle"
              className="min-w-9 px-2.5"
            >
              <span className={locale === 'th' ? 'font-bold text-primary' : 'text-muted-foreground max-sm:hidden'}>
                TH
              </span>
              <span className="text-muted-foreground max-sm:hidden" aria-hidden>
                /
              </span>
              <span className={locale === 'en' ? 'font-bold text-primary' : 'text-muted-foreground max-sm:hidden'}>
                EN
              </span>
            </Button>
          </div>
        </div>
        {/* Hidden while the tour runs (user feedback: the band covered what the tour points at); back once it ends. */}
        {demo && !touring && <DemoStrip />}
      </header>
      {/* At least a screen tall: the footer starts below the fold, so the Dashboard filling in after its first
          paint doesn't push a visible footer down (Lighthouse CLS). */}
      <main
        ref={mainRef}
        id="main"
        tabIndex={-1}
        className="relative mx-auto min-h-dvh w-full max-w-[1440px] flex-1 px-4 py-6 focus:outline-none"
      >
        <motion.div
          key={`${demo ? 'demo' : 'own'}:${pathname}`}
          initial={{ opacity: 0, y: 12, scale: 0.994 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 340, damping: 32 }}
          className="bg-background"
        >
          <Outlet />
        </motion.div>
      </main>
      {/* Bottom-right stack: the "new version" card, then the price-fetch pill (when running). */}
      <div className="pointer-events-none fixed right-4 bottom-20 left-4 z-40 flex flex-col items-end gap-2 md:bottom-4">
        {update && !updateDismissed && <UpdatePrompt update={update} onDismiss={() => setUpdateDismissed(true)} />}
        <OfflinePill />
        <PerfJobPill />
      </div>
      <MobileBottomNav
        importing={importing}
        toDecide={toDecide}
        onDemo={onDemo}
        demoChip={t('demo.chip')}
        importingLabel={t('nav.importing')}
      />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <TickerDrawer />
      <GlobalDropOverlay disabled={importing} />
      <ToastViewport />
      {touring && !importing && (
        <Suspense fallback={null}>
          <TourOverlay />
        </Suspense>
      )}
      {/* Extra bottom room on phones so the bottom nav doesn't cover the disclaimer. */}
      <footer className="border-t px-4 pt-4 pb-24 text-center text-xs text-muted-foreground md:pb-4">
        {t('app.disclaimer')} ·{' '}
        <NavLink to="/legal" className="underline underline-offset-2 hover:text-foreground" data-testid="legal-link">
          {t('app.legal')}
        </NavLink>
      </footer>
    </div>
  );
}
