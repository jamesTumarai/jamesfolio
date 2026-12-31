// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { GoalsPage } from '@/features/tools/GoalsPage';
import { RiskXRayPage } from '@/features/tools/RiskXRayPage';
import { RebalancePage } from '@/features/tools/RebalancePage';
import { SimulatorPage } from '@/features/tools/SimulatorPage';
import { WatchlistPage } from '@/features/tools/WatchlistPage';
import { NetWorthPage } from '@/features/tools/NetWorthPage';

vi.mock('@/features/dashboard/charts/EChart', () => ({
  EChart: () => <div data-testid="mock-chart" />,
}));

vi.mock('@/features/tools/usePortfolioData', () => ({
  usePortfolioData: () => ({
    loading: false,
    latestFx: 34.5,
    totalValueTHB: 500000,
    totalCostTHB: 420000,
    avgMonthlyDcaTHB: 15000,
    dcaStreakMonths: 8,
    hasOptions: false,
    positions: [
      {
        symbol: 'VOO',
        units: 20,
        priceCcy: 520,
        avgCostCcy: 480,
        costBasisTHB: 320000,
        valueCcy: 10400,
        valueTHB: 358800,
        weight: 71.76,
        currency: 'USD',
        market: 'OFFSHORE',
      },
      {
        symbol: 'SGOV',
        units: 40,
        priceCcy: 100.5,
        avgCostCcy: 100.2,
        costBasisTHB: 100000,
        valueCcy: 4020,
        valueTHB: 141200,
        weight: 28.24,
        currency: 'USD',
        market: 'OFFSHORE',
      },
    ],
    fifo: {
      lots: [
        {
          symbol: 'VOO',
          openDate: '2025-01-10',
          unitsRemaining: '20',
          costRemainingCcy: '9600',
          costRemainingTHB: '320000',
        },
      ],
    },
  }),
}));

describe('upgraded tool pages render without runtime errors', () => {
  it('renders GoalsPage cleanly', () => {
    const { container } = render(<MemoryRouter><GoalsPage /></MemoryRouter>);
    expect(container.textContent).toContain('เป้าหมายพอร์ต');
  });
  it('renders RiskXRayPage cleanly', () => {
    const { container } = render(<MemoryRouter><RiskXRayPage /></MemoryRouter>);
    expect(container.textContent).toContain('Risk X-Ray');
  });
  it('renders RebalancePage cleanly', () => {
    const { container } = render(<MemoryRouter><RebalancePage /></MemoryRouter>);
    expect(container.textContent).toContain('DCA');
  });
  it('renders SimulatorPage cleanly', () => {
    const { container } = render(<MemoryRouter><SimulatorPage /></MemoryRouter>);
    expect(container.textContent).toContain('FIFO');
  });
  it('renders WatchlistPage cleanly', () => {
    const { container } = render(<MemoryRouter><WatchlistPage /></MemoryRouter>);
    expect(container.textContent).toContain('Watchlist');
  });
  it('renders NetWorthPage cleanly', () => {
    const { container } = render(<MemoryRouter><NetWorthPage /></MemoryRouter>);
    expect(container.textContent).toContain('Net Worth');
  });
});
