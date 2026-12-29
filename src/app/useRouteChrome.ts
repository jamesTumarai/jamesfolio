import { useEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';

const TITLE_KEYS: Record<string, string> = {
  '': 'nav.dashboard',
  import: 'nav.import',
  transactions: 'nav.transactions',
  review: 'nav.review',
  tax: 'nav.tax',
  holdings: 'nav.holdings',
  dividends: 'nav.dividends',
  networth: 'nav.networth',
  'tools/manual': 'nav.manual',
  'tools/rebalance': 'nav.rebalance',
  'tools/simulator': 'nav.simulator',
  'tools/insurance': 'nav.insurance',
  'tools/goals': 'nav.goals',
  'tools/recap': 'nav.recap',
  'tools/risk': 'nav.risk',
  'tools/watchlist': 'nav.watchlist',
  'tools/digest': 'nav.digest',
  experimental: 'nav.experimental',
  settings: 'nav.settings',
  legal: 'app.legal',
};

/** Translation key of the page name for a path (static names only: never numbers or user data). */
export function pageTitleKey(pathname: string): string {
  const segs = pathname.split('/').filter(Boolean);
  const full = segs.slice(0, 2).join('/');
  if (full && TITLE_KEYS[full]) return TITLE_KEYS[full];
  return TITLE_KEYS[segs[0] ?? ''] ?? 'app.notFound.title';
}

/**
 * On every route change: the tab title names the page, the window scrolls to the top and focus moves to <main>, so
 * keyboard and screen-reader users start at the new page. Not on the first load, and not when only the hash or the
 * search changes (the pathname is the only trigger).
 */
export function useRouteChrome(mainRef: RefObject<HTMLElement | null>): void {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const previous = useRef<string | null>(null);
  const title = `${t(pageTitleKey(pathname))} · ${t('app.name')}`;
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => {
    if (previous.current !== null && previous.current !== pathname) {
      window.scrollTo(0, 0);
      mainRef.current?.focus({ preventScroll: true });
    }
    previous.current = pathname;
  }, [pathname, mainRef]);
}
