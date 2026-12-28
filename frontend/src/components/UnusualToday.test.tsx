import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UnusualToday } from './UnusualToday';
import { Cryptocurrency, MarketEvent, MarketRiskRow } from '../types/crypto';

function coin(coinGeckoId: string, symbol: string, name: string, risk: Partial<MarketRiskRow> = {}) {
  return {
    crypto: { coinGeckoId, symbol, name } as Cryptocurrency,
    risk: {
      coinId: coinGeckoId,
      asOf: '2026-12-27',
      volatility30d: 50,
      currentDrawdown: -0.2,
      valueAtRisk95: 0.05,
      regime: { trend: 'down', movingAverage: 100, priceToMovingAverage: 0.97, volatilityPercentile: 0.823, volatilityLevel: 'high' },
      lastDayReturn: -0.0912,
      lastDayValueAtRisk95: 0.0634,
      ...risk,
    } as MarketRiskRow,
  };
}

const coins = [coin('bitcoin', 'BTC', 'Bitcoin'), coin('ethereum', 'ETH', 'Ethereum'), coin('solana', 'SOL', 'Solana')];

function renderSection(events: MarketEvent[]) {
  return render(
    <MemoryRouter>
      <UnusualToday coins={coins} events={events} previousComputedAt="2026-12-26T01:00:12.000Z" />
    </MemoryRouter>
  );
}

describe('UnusualToday', () => {
  it('lists each flagged coin in market-cap order with every event, linked to its Risk tab', () => {
    renderSection([
      { coinId: 'solana', kind: 'trendUp' },
      { coinId: 'bitcoin', kind: 'varBreach' },
      { coinId: 'bitcoin', kind: 'trendDown' },
      { coinId: 'bitcoin', kind: 'volatilityHigh' },
      { coinId: 'not-in-the-top-20', kind: 'varBreach' },
    ]);

    const links = screen.getAllByRole('link').filter(a => a.getAttribute('href')?.startsWith('/crypto/'));
    expect(links.map(a => a.getAttribute('href'))).toEqual(['/crypto/BTC?tab=risk', '/crypto/SOL?tab=risk']);

    const bitcoin = links[0].closest('li') as HTMLElement;
    expect(within(bitcoin).getAllByRole('listitem').map(li => li.textContent)).toEqual([
      'Fell 9.1% on Dec 27, more than its one-day 95% VaR of 6.3%',
      'Closed below its 200-day average',
      '30-day volatility moved into the top third of the past year (82nd percentile)',
    ]);
    expect(links[1].closest('li')).toHaveTextContent('Closed above its 200-day average');
  });

  it('names the run it compares against and links the definitions', () => {
    renderSection([]);
    expect(screen.getByText(/Changes since the Dec 26 run/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'VaR backtests' })).toHaveAttribute('href', '/methodology#backtesting');
    expect(screen.getByRole('link', { name: 'regimes' })).toHaveAttribute('href', '/methodology#regime');
  });

  it('says when nothing changed, so an empty section reads as a result', () => {
    renderSection([{ coinId: 'not-in-the-top-20', kind: 'trendDown' }]);
    expect(
      screen.getByText(
        'Nothing unusual among these 3 coins. None lost more than its one-day 95% VaR, closed on the other side of its ' +
          '200-day average or moved into or out of the top third for volatility.'
      )
    ).toBeInTheDocument();
  });

  it('claims no VaR check for a snapshot stored before it existed', () => {
    const older = coins.map(c => ({ ...c, risk: { ...c.risk, lastDayReturn: undefined, lastDayValueAtRisk95: undefined } }));
    render(
      <MemoryRouter>
        <UnusualToday coins={older} events={[]} previousComputedAt="2026-12-26T01:00:12.000Z" />
      </MemoryRouter>
    );
    expect(
      screen.getByText(
        'Nothing unusual among these 3 coins. None closed on the other side of its 200-day average or moved into or ' +
          'out of the top third for volatility.'
      )
    ).toBeInTheDocument();
  });
});
