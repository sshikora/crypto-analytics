import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useQuery } from '@apollo/client';
import NotificationRulesList from './NotificationRulesList';
import { useNotifications } from '../context/NotificationContext';
import { CrossDirection, NotificationRuleType } from '../types/notification';

vi.mock('../context/NotificationContext', () => ({
  useNotifications: vi.fn(),
}));
vi.mock('@apollo/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@apollo/client')>()),
  useQuery: vi.fn(),
}));

const riskRule = {
  ruleId: 'rule-456',
  userId: 'user-123',
  coinId: 'bitcoin',
  coinSymbol: 'BTC',
  ruleType: NotificationRuleType.RISK_EVENT,
  maPeriods: [],
  crossDirection: CrossDirection.BOTH,
  riskEvents: ['varBreach' as const, 'volatilityHigh' as const],
  inAppEnabled: true,
  emailEnabled: true,
  isActive: true,
  createdAt: '2026-12-28T00:00:00Z',
  updatedAt: '2026-12-28T00:00:00Z',
};

function renderList(coinId: string, rules: typeof riskRule[]) {
  vi.mocked(useNotifications).mockReturnValue({
    getRulesForCoin: () => rules,
    deleteRule: vi.fn(),
    isLoading: false,
  } as never);
  vi.mocked(useQuery).mockReturnValue({ data: { marketRisk: { rows: [{ coinId: 'bitcoin' }] } } } as never);
  render(<NotificationRulesList coinId={coinId} coinSymbol={coinId === 'bitcoin' ? 'BTC' : 'XYZ'} />);
}

describe('NotificationRulesList', () => {
  it('shows a risk change rule by the changes it reports, with no direction', () => {
    renderList('bitcoin', [riskRule]);

    expect(screen.getByText('Risk changes')).toBeInTheDocument();
    expect(screen.getByText('Lost more than its one-day 95% VaR')).toBeInTheDocument();
    expect(screen.getByText('Volatility moved into the top third of the past year')).toBeInTheDocument();
    expect(screen.queryByText(/Direction:/)).not.toBeInTheDocument();
  });

  it('offers risk changes only for coins in the nightly models', () => {
    renderList('some-small-coin', []);

    fireEvent.click(screen.getByRole('button', { name: /add alert/i }));
    expect(screen.getByRole('button', { name: 'Risk changes' })).toBeDisabled();
  });
});
