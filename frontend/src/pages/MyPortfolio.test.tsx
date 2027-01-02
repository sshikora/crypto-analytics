import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { DocumentNode } from 'graphql';
import { useMutation, useQuery } from '@apollo/client';
import { MyPortfolio } from './MyPortfolio';
import { useAuth } from '../context/AuthContext';
import { GET_MARKET_RISK, GET_TOP_CRYPTOCURRENCIES } from '../services/queries';
import { GET_MY_HOLDINGS, GET_MY_HOLDINGS_RISK, SAVE_HOLDINGS } from '../services/holdingsQueries';
import { COVERED_COINS } from '../test/coveredCoins';
import fixture from '../test/fixtures/holdingsRisk.json';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@apollo/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client')>()),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

const saveHoldings = vi.fn(() => Promise.resolve());
const deleteHoldings = vi.fn(() => Promise.resolve());
const top = [
  ...COVERED_COINS.map((c, i) => ({ id: i + 1, coinGeckoId: c.coinId, symbol: c.symbol.toLowerCase(), name: c.name, currentPrice: c.price })),
  // Outside the nightly models, so it can't be held
  { id: 99, coinGeckoId: 'not-modelled', symbol: 'nm', name: 'Not Modelled', currentPrice: 1 },
];
const saved = fixture.myHoldingsRisk.holdings.map(h => ({ coinId: h.coinId, quantity: h.quantity }));

function mockQueries(holdings = saved) {
  const results = new Map<DocumentNode, unknown>([
    [GET_TOP_CRYPTOCURRENCIES, { data: { topCryptocurrencies: top } }],
    [GET_MARKET_RISK, { data: { marketRisk: { rows: COVERED_COINS.map(c => ({ coinId: c.coinId })) } } }],
    [GET_MY_HOLDINGS, { data: { myHoldings: { holdings, updatedAt: holdings.length ? '2027-01-01T18:00:00.000Z' : null } } }],
    [GET_MY_HOLDINGS_RISK, { data: { myHoldingsRisk: fixture.myHoldingsRisk } }],
  ]);
  vi.mocked(useQuery).mockImplementation(((query: DocumentNode, options?: { skip?: boolean }) =>
    options?.skip ? { loading: false } : { loading: false, ...(results.get(query) as object) }) as never);
}

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <MyPortfolio />
      </MemoryRouter>
    </HelmetProvider>
  );
}

describe('MyPortfolio', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ isAuthenticated: true, isLoading: false } as never);
    vi.mocked(useMutation).mockImplementation(((mutation: DocumentNode) =>
      [mutation === SAVE_HOLDINGS ? saveHoldings : deleteHoldings, { loading: false }]) as never);
    mockQueries();
  });

  it('asks a signed-out visitor to sign in and come back here', () => {
    vi.mocked(useAuth).mockReturnValue({ isAuthenticated: false, isLoading: false } as never);
    renderPage();

    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=/portfolio');
    expect(useQuery).not.toHaveBeenCalled();
  });

  it('keeps the page out of analytics', () => {
    const { container } = renderPage();

    expect(container.querySelector('.ph-no-capture')).toContainElement(screen.getByText('$80,807'));
  });

  it('lists the saved holdings and their risk', () => {
    renderPage();

    expect(screen.getByLabelText('Quantity of Bitcoin (BTC)')).toHaveValue('0.5');
    expect(screen.getByRole('region', { name: "Your portfolio's risk" })).toHaveTextContent('$1,921');
  });

  it('offers only the coins the nightly models cover', () => {
    mockQueries([]);
    renderPage();
    const options = [...(screen.getByLabelText('Add a coin') as HTMLSelectElement).options].map(o => o.textContent);

    expect(options).toContain('BUIDL — BlackRock USD Institutional Digital Liquidity Fund');
    expect(options.some(o => o?.includes('Not Modelled'))).toBe(false);
    expect(screen.queryByRole('region', { name: "Your portfolio's risk" })).not.toBeInTheDocument();
    expect(vi.mocked(useQuery).mock.calls.find(([q]) => q === GET_MY_HOLDINGS_RISK)?.[1]).toMatchObject({ skip: true });
  });

  it('saves the edited list', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Quantity of Bitcoin (BTC)'), { target: { value: '0.75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(saveHoldings).toHaveBeenCalledWith({
      variables: { holdings: saved.map(h => (h.coinId === 'bitcoin' ? { ...h, quantity: 0.75 } : h)) },
    });
  });
});
