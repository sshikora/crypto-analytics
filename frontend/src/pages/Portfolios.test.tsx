import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { useQuery } from '@apollo/client';
import { Portfolios } from './Portfolios';
import { PortfolioSnapshot } from '../types/crypto';

vi.mock('@apollo/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@apollo/client')>()),
  useQuery: vi.fn(),
}));

// Recharts measures its container, which jsdom can't do; the chart's own rendering is checked in the browser
vi.mock('../components/PortfolioRiskReturnChart', () => ({ PortfolioRiskReturnChart: () => <div>chart</div> }));

const coin = (coinId: string, symbol: string, name: string, annualizedVolatility: number, windowReturn: number) => ({
  coinId,
  symbol,
  name,
  marketCap: 1e9,
  annualizedVolatility,
  windowReturn,
});

const snapshot: PortfolioSnapshot = {
  asOf: '2026-12-07',
  windowStart: '2026-09-08',
  observations: 90,
  maxWeight: 0.2,
  shrinkage: 0.489,
  averageCorrelation: 0.551,
  coins: [
    coin('bitcoin', 'BTC', 'Bitcoin', 0.54, -0.413),
    coin('tron', 'TRX', 'TRON', 0.34, -0.211),
    coin('near', 'NEAR', 'NEAR Protocol', 1.32, 0.25),
  ],
  portfolios: [
    {
      strategy: 'maxSharpe',
      holdings: [{ coinId: 'near', weight: 1, riskShare: 1 }],
      forecastVolatility: 1.325,
      windowReturn: 0.25,
      effectiveHoldings: 1,
    },
    {
      strategy: 'capWeight',
      holdings: [
        { coinId: 'bitcoin', weight: 0.685, riskShare: 0.713 },
        { coinId: 'tron', weight: 0.2, riskShare: 0.1 },
        { coinId: 'near', weight: 0.115, riskShare: 0.187 },
      ],
      forecastVolatility: 0.513,
      windowReturn: -0.403,
      effectiveHoldings: 2.0,
    },
    {
      strategy: 'minVarianceCapped',
      holdings: [
        { coinId: 'tron', weight: 0.6, riskShare: 0.45 },
        { coinId: 'bitcoin', weight: 0.4, riskShare: 0.55 },
      ],
      forecastVolatility: 0.362,
      windowReturn: -0.28,
      effectiveHoldings: 1.9,
    },
    {
      strategy: 'riskParity',
      holdings: [
        { coinId: 'tron', weight: 0.5, riskShare: 1 / 3 },
        { coinId: 'bitcoin', weight: 0.3, riskShare: 1 / 3 },
        { coinId: 'near', weight: 0.2, riskShare: 1 / 3 },
      ],
      forecastVolatility: 0.455,
      windowReturn: -0.282,
      effectiveHoldings: 2.6,
    },
  ],
};

function mockQuery(portfolios: PortfolioSnapshot | null) {
  vi.mocked(useQuery).mockReturnValue({ data: { portfolios }, loading: false, error: undefined } as never);
}

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <Portfolios />
      </MemoryRouter>
    </HelmetProvider>
  );
}

function card(name: string) {
  return screen.getByRole('heading', { level: 3, name }).closest('.card') as HTMLElement;
}

describe('Portfolios', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery(snapshot);
  });

  it('shows the four portfolios in a fixed order with their forecast, return and effective coins', () => {
    renderPage();

    const names = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    expect(names).toEqual(['Market-cap weighted', 'Minimum variance, 20% cap', 'Risk parity', 'Highest Sharpe (hindsight)']);
    const capWeight = card('Market-cap weighted');
    expect(within(capWeight).getByText('51%')).toBeInTheDocument();
    expect(within(capWeight).getByText('-40.3%')).toBeInTheDocument();
    expect(within(capWeight).getByText('2.0')).toBeInTheDocument();
    expect(within(capWeight).getByText('of 3 held')).toBeInTheDocument();
    expect(within(card('Highest Sharpe (hindsight)')).getByText('+25.0%')).toBeInTheDocument();
    expect(within(card('Highest Sharpe (hindsight)')).getByText(/not what to buy/)).toBeInTheDocument();
    expect(screen.getByText('90 daily returns, Sep 8, 2026 to Dec 7, 2026')).toBeInTheDocument();
  });

  it('opens on capped minimum variance and lists its holdings by weight with each coin’s share of risk', () => {
    renderPage();

    const panel = screen.getByRole('tabpanel');
    expect(screen.getByRole('tab', { name: 'Min variance' })).toHaveAttribute('aria-selected', 'true');
    expect(within(panel).getByText('Bitcoin carries the most risk: 40.0% of the weight and 55.0% of the risk. The other coin gets no weight.')).toBeInTheDocument();
    const rows = within(panel).getAllByRole('row').slice(1);
    expect(rows.map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['TRX', 'BTC']);
    expect(within(rows[0]).getByText('60.0%')).toBeInTheDocument();
    expect(within(rows[0]).getByText('45.0%')).toBeInTheDocument();
    expect(within(rows[0]).getByText('34%')).toBeInTheDocument();
    expect(within(rows[0]).getByText('-21.1%')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('link', { name: 'TRX' })).toHaveAttribute('href', '/crypto/TRX');
  });

  it('switches holdings when another portfolio is picked', () => {
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: 'Market cap' }));

    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getAllByRole('row')).toHaveLength(4);
    expect(within(panel).getByText('Bitcoin carries the most risk: 68.5% of the weight and 71.3% of the risk.')).toBeInTheDocument();
  });

  it('explains the shrinkage and correlation behind the covariance', () => {
    renderPage();

    expect(screen.getByText(/shrunk 49% of the way towards a matrix where every pair has the average correlation, now 0.55/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'How they are built →' })).toHaveAttribute('href', '/methodology#portfolios');
    expect(screen.getByRole('link', { name: 'Why minimum variance is capped →' })).toHaveAttribute('href', '/research/minimum-variance-weight-cap');
  });

  it('says the portfolios come with the nightly run before the first one', () => {
    mockQuery(null);
    renderPage();

    expect(screen.getByText(/will appear after it next completes/)).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });
});
