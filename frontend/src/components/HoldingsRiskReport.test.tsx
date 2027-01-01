import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HoldingsRiskReport } from './HoldingsRiskReport';
import { COVERED_COINS } from '../test/coveredCoins';
import fixture from '../test/fixtures/holdingsRisk.json';
import type { HoldingsRisk } from '../types/holdings';

const risk = fixture.myHoldingsRisk as HoldingsRisk;
const coins = new Map(COVERED_COINS.map(c => [c.coinId, c]));

function renderReport(value: HoldingsRisk = risk) {
  return render(
    <MemoryRouter>
      <HoldingsRiskReport risk={value} coins={coins} />
    </MemoryRouter>
  );
}

describe('HoldingsRiskReport', () => {
  it('leads with value, VaR in dollars, volatility and effective coins, beside Bitcoin', () => {
    renderReport();
    const summary = screen.getByRole('region', { name: "Your portfolio's risk" });

    expect(within(summary).getByText('At the Oct 21, 2026 close')).toBeInTheDocument();
    expect(within(summary).getByText('$80,807')).toBeInTheDocument();
    expect(within(summary).getByText('$1,921')).toBeInTheDocument();
    expect(within(summary).getByText('2.4%; in Bitcoin $1,953')).toBeInTheDocument();
    expect(within(summary).getByText('38%')).toBeInTheDocument();
    expect(within(summary).getByText('2.8')).toBeInTheDocument();
    expect(summary).toHaveTextContent('lose at least $1,921, and on those days $2,719 on average');
    expect(summary).toHaveTextContent('moved 1.01× as much as Bitcoin on average, with a correlation of 0.97');
  });

  it('shows where the risk comes from, largest holding first', () => {
    renderReport();
    const section = screen.getByRole('region', { name: 'Where the risk comes from' });
    const rows = within(section).getAllByRole('row').slice(1);

    expect(section).toHaveTextContent('Bitcoin carries the most risk: 51.3% of the value and 48.6% of the risk.');
    expect(rows.map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['BTC', 'ETH', 'SOL', 'USDT', 'BUIDL']);
    expect(within(rows[0]).getByRole('link', { name: 'BTC' })).toHaveAttribute('href', '/crypto/BTC');
    expect(rows[4]).toHaveTextContent('2,000');
    expect(rows[4]).toHaveTextContent('0.0%');
  });

  it('colours the correlations and leaves the flat fund blank', () => {
    renderReport();
    const section = screen.getByRole('region', { name: 'How your coins move together' });
    const fundRow = within(section).getByRole('row', { name: /^BUIDL/ });

    expect(section).toHaveTextContent('The average pair is 0.68.');
    expect(within(fundRow).getAllByRole('cell').every(c => c.textContent === '—')).toBe(true);
  });

  it("reports the VaR backtest against what a 95% VaR allows", () => {
    renderReport();

    expect(screen.getByRole('region', { name: 'Has the VaR held up?' })).toHaveTextContent(
      'The loss went beyond it on 9 days, where about 9 would be expected. That is consistent with a 95% VaR.'
    );
  });

  it('says which coins had days without a price', () => {
    const gappy = { ...risk, holdings: risk.holdings.map(h => (h.coinId === 'solana' ? { ...h, filledDays: 12 } : h)) };
    renderReport(gappy);

    expect(screen.getByRole('region', { name: 'How it is measured' })).toHaveTextContent(
      'CoinGecko has no price for SOL on 12 days in this span'
    );
  });

  it('explains a missing VaR or volatility when the coins share too little history', () => {
    renderReport({ ...risk, observations: 200, valueAtRisk: null });
    expect(screen.getByText(/VaR needs 240 days of prices for every holding, 180 to fit and 60 to check it; these holdings share 200/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Has the VaR held up?' })).not.toBeInTheDocument();
  });

  it('explains missing volatility', () => {
    renderReport({ ...risk, observations: 60, volatility: null, valueAtRisk: null });
    expect(screen.getByText('Volatility needs 90 days of prices for every holding; these holdings share 60.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'How your coins move together' })).not.toBeInTheDocument();
  });
});
