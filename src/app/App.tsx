import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { MotionConfig } from 'motion/react';
import { Layout } from './Layout';
import { NeedsDocuments } from './NeedsDocuments';
import { NotFoundPage } from './NotFoundPage';
import { RouteError } from './RouteError';
import { VaultGate } from './VaultGate';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { TaxErrorBoundary } from '@/features/tax/TaxErrorBoundary';
import { ChartLoader } from '@/components/ChartLoader';
import * as load from './routeLoaders';

/**
 * Routes other than the Dashboard load on first visit, so the first paint doesn't parse the table, review, import
 * and backup code (TanStack Table, zod, …). They are also fetched ahead of time (routeLoaders.ts: when idle, and on
 * hover or touch of a nav link), and everything is precached by the service worker, so it works offline.
 */
const { lazyPage } = load;
const ImportPage = lazyPage(load.loadImport, (m) => m.ImportPage);
const TransactionsPage = lazyPage(load.loadTransactions, (m) => m.TransactionsPage);
const ReviewPage = lazyPage(load.loadReview, (m) => m.ReviewPage);
const TaxPage = lazyPage(load.loadTax, (m) => m.TaxPage);
const GmailGuidePage = lazyPage(load.loadGmailGuide, (m) => m.GmailGuidePage);
const OutlookGuidePage = lazyPage(load.loadOutlookGuide, (m) => m.OutlookGuidePage);
const ExperimentalPage = lazyPage(load.loadExperimental, (m) => m.ExperimentalPage);
const LegalPage = lazyPage(load.loadLegal, (m) => m.LegalPage);
const SettingsPage = lazyPage(load.loadSettings, (m) => m.SettingsPage);
const DividendsPage = lazyPage(load.loadDividends, (m) => m.DividendsPage);
const RebalancePage = lazyPage(load.loadRebalance, (m) => m.RebalancePage);
const SimulatorPage = lazyPage(load.loadSimulator, (m) => m.SimulatorPage);
const InsurancePage = lazyPage(load.loadInsurance, (m) => m.InsurancePage);
const GoalsPage = lazyPage(load.loadGoals, (m) => m.GoalsPage);
const RecapPage = lazyPage(load.loadRecap, (m) => m.RecapPage);
const RiskXRayPage = lazyPage(load.loadRiskXRay, (m) => m.RiskXRayPage);
const WatchlistPage = lazyPage(load.loadWatchlist, (m) => m.WatchlistPage);
const DigestPage = lazyPage(load.loadDigest, (m) => m.DigestPage);
const NetWorthPage = lazyPage(load.loadNetWorth, (m) => m.NetWorthPage);
const HoldingsPage = lazyPage(load.loadHoldings, (m) => m.HoldingsPage);
const ManualEntryPage = lazyPage(load.loadManualEntry, (m) => m.ManualEntryPage);

const page = (node: ReactNode) => <Suspense fallback={<ChartLoader />}>{node}</Suspense>;

// Spec §10.1 information architecture.
const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    // Stands alone (no Layout state): a crash above a page still leaves a way out.
    errorElement: <RouteError />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'import', element: page(<ImportPage />) },
      // How to get the files out of the mailbox Dime writes to (user feedback).
      { path: 'import/gmail', element: page(<GmailGuidePage />) },
      { path: 'import/outlook', element: page(<OutlookGuidePage />) },
      {
        path: 'transactions',
        element: page(
          <NeedsDocuments page="transactions">
            <TransactionsPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'review',
        element: page(
          <NeedsDocuments page="review">
            <ReviewPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tax',
        element: page(
          <NeedsDocuments page="tax">
            <TaxErrorBoundary>
              <TaxPage />
            </TaxErrorBoundary>
          </NeedsDocuments>,
        ),
      },
      {
        path: 'dividends',
        element: page(
          <NeedsDocuments page="dividends">
            <DividendsPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/rebalance',
        element: page(
          <NeedsDocuments page="rebalance">
            <RebalancePage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/simulator',
        element: page(
          <NeedsDocuments page="simulator">
            <SimulatorPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/insurance',
        element: page(
          <NeedsDocuments page="insurance">
            <InsurancePage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/goals',
        element: page(
          <NeedsDocuments page="goals">
            <GoalsPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/recap',
        element: page(
          <NeedsDocuments page="recap">
            <RecapPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/risk',
        element: page(
          <NeedsDocuments page="risk">
            <RiskXRayPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/watchlist',
        element: page(
          <NeedsDocuments page="watchlist">
            <WatchlistPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'tools/digest',
        element: page(
          <NeedsDocuments page="digest">
            <DigestPage />
          </NeedsDocuments>,
        ),
      },
      {
        path: 'holdings',
        element: page(
          <NeedsDocuments page="holdings">
            <HoldingsPage />
          </NeedsDocuments>,
        ),
      },
      { path: 'tools/manual', element: page(<ManualEntryPage />) },
      {
        path: 'networth',
        element: page(
          <NeedsDocuments page="networth">
            <NetWorthPage />
          </NeedsDocuments>,
        ),
      },
      { path: 'experimental', element: page(<ExperimentalPage />) },
      { path: 'settings', element: page(<SettingsPage />) },
      { path: 'legal', element: page(<LegalPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
], { basename: import.meta.env.BASE_URL });

/**
 * Dev server only: /dev/showcase plays the price fetch's wait screen on made-up series, outside the vault and the
 * router. `import.meta.env.DEV` is false in a build, so the bundler drops this import and the page with it.
 */
const ShowcasePlayground = import.meta.env.DEV
  ? lazy(() => import('@/dev/ShowcasePlayground').then((m) => ({ default: m.ShowcasePlayground })))
  : null;

export function App() {
  if (ShowcasePlayground && window.location.pathname === '/dev/showcase') {
    return (
      <Suspense fallback={null}>
        <ShowcasePlayground />
      </Suspense>
    );
  }
  return (
    <MotionConfig reducedMotion="user">
      <VaultGate>
        <RouterProvider router={router} />
      </VaultGate>
    </MotionConfig>
  );
}
