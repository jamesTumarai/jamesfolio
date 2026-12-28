import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Camera, Compass, FlaskConical, LayoutGrid, LineChart, Scale, Sparkles, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { AnimatedSwitch, PageShell } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useAfterIdle } from '@/lib/useAfterIdle';
import { formatDate } from '@/lib/formatDate';
import { fileDate } from '@/export/download';
import { usePrefs } from '@/app/prefs';
import { useDecideCount } from '@/features/review/useDecideCount';
import type { DashFilters } from './model';
import { useDashboardModel } from './dashboardClient';
import { Filters, type Preset } from './Filters';
import { Insights } from './Summary';
import { KpiStrip } from './KpiSummary';
import { DashboardEmpty } from './DashboardEmpty';
import { DashboardWhtBanner } from '@/features/tax/WhtBanner';
import { startTour } from '@/features/tour/tourStore';

const Widgets = lazy(() => import('./Widgets'));

const CHARTS_PLACEHOLDER = <div className="h-96 animate-pulse rounded-card bg-muted" aria-busy="true" />;

const INITIAL: DashFilters = { symbols: [], market: 'OFFSHORE', currency: 'THB' };

/** Ledger facts kept from M1 (and used by tests): files, counted rows, files to review, last trade. */
function LedgerFacts({
  stats,
  locale,
}: {
  stats: { documents: number; counted: number; needsReview: number; lastTrade?: string };
  locale: 'th' | 'en';
}) {
  const { t } = useTranslation();
  const item = (label: string, value: string | number, testId: string) => (
    <span className="whitespace-nowrap">
      {label}{' '}
      <span className="num font-medium text-foreground" data-testid={testId}>
        {value}
      </span>
    </span>
  );
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      {item(t('dashboard.documents'), stats.documents, 'kpi-documents')}
      {item(t('dashboard.transactions'), stats.counted, 'kpi-counted')}
      {item(t('dashboard.needsReview'), stats.needsReview, 'kpi-review')}
      {item(t('dashboard.lastTrade'), formatDate(stats.lastTrade, locale), 'kpi-last')}
    </p>
  );
}

/** Spec §6 Dashboard: filters, KPI strip, insights, then the chart grid. */
export function DashboardPage() {
  const { t } = useTranslation();
  const locale = usePrefs((s) => s.locale);
  const dashMode = usePrefs((s) => s.dashMode);
  const setDashMode = usePrefs((s) => s.setDashMode);
  const optionMode = usePrefs((s) => s.optionMode);
  const setOptionMode = usePrefs((s) => s.setOptionMode);
  // Mask mode prints placeholders here instead of blurring (user feedback). Subscribing re-renders the page, and its
  // formatters read the flag; nothing is remounted, so charts keep their state and the layout doesn't move.
  usePrefs((s) => s.mask);
  const [params, setParams] = useSearchParams();
  const sample = params.get('sample') === '1';
  const toDecide = useDecideCount();
  const [filters, setFilters] = useState<DashFilters>(INITIAL);
  const [preset, setPreset] = useState<Preset>('all');
  const touch = useMediaQuery('(pointer: coarse)');
  const today = fileDate();
  // The chart grid (and its ~250 KB ECharts chunk) loads once the KPI strip and insights have painted, so it doesn't
  // hold up the text the user reads first (Lighthouse LCP).
  const chartsReady = useAfterIdle();

  // Everything heavy (IndexedDB reads, cost lots, metrics) happens in the dashboard worker.
  const effectiveFilters: DashFilters = { ...filters, optionMode };
  const state = useDashboardModel(effectiveFilters, sample, today);
  const model = state?.model ?? null;

  if (!state) return null;

  if (!sample && state.stats.documents === 0) {
    return <DashboardEmpty touch={touch} />;
  }

  return (
    <PageShell className="relative space-y-4">
      <div className="space-y-4" data-mask-text>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-end gap-3">
            <h1 className="text-2xl font-semibold">{t('nav.dashboard')}</h1>
            {!sample && <LedgerFacts stats={state.stats} locale={locale} />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              size="sm"
              tone="primary"
              value={dashMode}
              onChange={setDashMode}
              ariaLabel={locale === 'th' ? 'โหมดการแสดงผล' : 'View mode'}
              options={[
                {
                  value: 'simple',
                  label: (
                    <>
                      <Sparkles className="size-3.5" aria-hidden />
                      {locale === 'th' ? 'กระชับ' : 'Simple'}
                    </>
                  ),
                },
                {
                  value: 'pro',
                  label: (
                    <>
                      <LayoutGrid className="size-3.5" aria-hidden />
                      {locale === 'th' ? 'วิเคราะห์เต็ม (Pro)' : 'Full Pro'}
                    </>
                  ),
                },
              ]}
            />
            <Link
              to="/tools/rebalance"
              className="hidden h-8 items-center gap-1.5 rounded-xl border bg-card px-2.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground sm:inline-flex"
            >
              <Scale className="size-3.5 text-primary" aria-hidden />
              {locale === 'th' ? 'วางแผน DCA' : 'Rebalance'}
            </Link>
            <Link
              to="/tools/recap"
              className="hidden h-8 items-center gap-1.5 rounded-xl border bg-card px-2.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground sm:inline-flex"
            >
              <Camera className="size-3.5 text-primary" aria-hidden />
              {locale === 'th' ? 'การ์ดแชร์พอร์ต' : 'Recap Card'}
            </Link>
          </div>
        </div>
        {sample && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-info/15 p-3 text-sm"
            role="status"
            data-testid="sample-banner"
          >
            <span className="flex items-center gap-2">
              <FlaskConical className="size-4" aria-hidden /> {t('dash.sampleBanner')}
            </span>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <button
                type="button"
                className="inline-flex items-center gap-1 font-medium underline"
                onClick={startTour}
                data-testid="sample-tour"
              >
                <Compass className="size-4" aria-hidden /> {t('tour.start')}
              </button>
              <Link
                to="/experimental?sample=1"
                className="inline-flex items-center gap-1 font-medium underline"
                data-testid="sample-experimental"
              >
                <LineChart className="size-4" aria-hidden /> {t('dash.sampleExperimental')}
              </Link>
              <button
                type="button"
                className="inline-flex items-center gap-1 font-medium underline"
                onClick={() => setParams({})}
              >
                <X className="size-4" aria-hidden /> {t('dash.sampleExit')}
              </button>
            </span>
          </div>
        )}
        {!sample && toDecide > 0 && (
          <Link
            to="/review"
            data-testid="decide-banner"
            className="flex items-center justify-between gap-2 rounded-card bg-danger/10 p-4 font-medium hover:bg-danger/15"
          >
            <span>⛔ {t('review.banner', { count: toDecide })}</span>
            <span className="text-sm underline">{t('review.bannerLink')}</span>
          </Link>
        )}
        {!sample && <DashboardWhtBanner />}
        {model && !model.empty && (
          <Filters
            value={effectiveFilters}
            preset={preset}
            symbols={model.allSymbols}
            hasThai={state.hasThai}
            hasOptions={model.hasOptions}
            today={today}
            onOptionMode={setOptionMode}
            onChange={(f, p) => {
              setFilters(f);
              setPreset(p);
            }}
          />
        )}
        {!model || model.empty ? (
          <Card className="text-center text-muted-foreground" data-testid="dashboard-no-trades">
            {t('dash.noTrades')}
          </Card>
        ) : (
          <>
            <KpiStrip m={model} locale={locale} />
            <Insights m={model} locale={locale} />
            <AnimatedSwitch viewKey={model.tradeCount === 0 ? 'empty' : dashMode}>
              {model.tradeCount === 0 ? (
                <Card className="text-center text-muted-foreground" data-testid="dashboard-filtered-empty">
                  {t('dash.filteredEmpty')}
                </Card>
              ) : dashMode === 'simple' ? (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-dashed bg-card/60 p-4 text-sm">
                  <span className="text-muted-foreground">
                    {locale === 'th'
                      ? 'กำลังแสดงโหมดกระชับ (KPI + สรุปสำคัญ) — สลับเป็น "วิเคราะห์เต็ม (Pro)" เพื่อดูกราฟทั้งหมด 20+ ตัว'
                      : 'Showing Simple View (KPIs + Insights) — switch to "Full Pro" to view all 20+ interactive charts.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDashMode('pro')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                  >
                    <LayoutGrid className="size-3.5" aria-hidden />
                    {locale === 'th' ? 'เปิดกราฟทั้งหมด' : 'Show All Charts'}
                  </button>
                </Card>
              ) : (
                <Suspense fallback={CHARTS_PLACEHOLDER}>
                  {chartsReady ? <Widgets m={model} locale={locale} /> : CHARTS_PLACEHOLDER}
                </Suspense>
              )}
            </AnimatedSwitch>
          </>
        )}
      </div>
    </PageShell>
  );
}
