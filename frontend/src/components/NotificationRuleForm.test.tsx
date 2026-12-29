import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import NotificationRuleForm from './NotificationRuleForm';
import { useNotifications } from '../context/NotificationContext';
import { CrossDirection, NotificationRule, NotificationRuleType } from '../types/notification';

vi.mock('../context/NotificationContext', () => ({
  useNotifications: vi.fn(),
}));
vi.mock('../services/analytics', () => ({ track: vi.fn() }));

const createRule = vi.fn();

const updateRule = vi.fn();

function renderForm({
  riskCovered = true,
  rules = [] as NotificationRule[],
  existingRule,
}: { riskCovered?: boolean; rules?: NotificationRule[]; existingRule?: NotificationRule } = {}) {
  vi.mocked(useNotifications).mockReturnValue({
    createRule,
    updateRule,
    getRulesForCoin: () => rules,
  } as never);
  render(
    <NotificationRuleForm
      coinId="bitcoin"
      coinSymbol="BTC"
      riskCovered={riskCovered}
      existingRule={existingRule}
      onClose={vi.fn()}
    />
  );
}

// The periods currently selected
function pressed(): string[] {
  return screen
    .getAllByRole('button', { pressed: true })
    .map(button => button.textContent ?? '')
    .filter(label => label.endsWith('-day'));
}

const riskRule: NotificationRule = {
  ruleId: 'rule-456',
  userId: 'user-123',
  coinId: 'bitcoin',
  coinSymbol: 'BTC',
  ruleType: NotificationRuleType.RISK_EVENT,
  maPeriods: [],
  crossDirection: CrossDirection.BOTH,
  riskEvents: ['varBreach'],
  inAppEnabled: true,
  emailEnabled: true,
  isActive: true,
  createdAt: '2026-12-28T00:00:00Z',
  updatedAt: '2026-12-28T00:00:00Z',
};

describe('NotificationRuleForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createRule.mockResolvedValue(undefined);
    updateRule.mockResolvedValue(undefined);
  });

  it('creates a price alert against a single average, such as the 200-day', async () => {
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'Price vs MA' }));
    expect(screen.getByText('Moving Average Period')).toBeInTheDocument();
    expect(pressed()).toEqual(['21-day']);

    fireEvent.click(screen.getByRole('button', { name: '200-day' }));
    expect(pressed()).toEqual(['200-day']);

    fireEvent.click(screen.getByRole('button', { name: /create/i }));
    await waitFor(() => expect(createRule).toHaveBeenCalled());
    expect(createRule.mock.calls[0][0]).toMatchObject({ ruleType: 'PRICE_MA_CROSSOVER', maPeriods: [200] });
  });

  it('goes back to two periods when switching from a price alert to a crossover', async () => {
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'Price vs MA' }));
    fireEvent.click(screen.getByRole('button', { name: 'MA Crossover' }));
    expect(pressed()).toEqual(['7-day', '21-day']);

    fireEvent.click(screen.getByRole('button', { name: /create/i }));
    await waitFor(() => expect(createRule).toHaveBeenCalled());
    expect(createRule.mock.calls[0][0]).toMatchObject({ ruleType: 'MA_CROSSOVER', maPeriods: [7, 21] });
  });

  it('creates a risk change alert with every change checked by default, and no periods or direction', async () => {
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'Risk changes' }));
    expect(screen.queryByText('Alert Direction')).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { checked: true }).map(box => box.parentElement!.textContent)).toEqual([
      'Lost more than its one-day 95% VaR',
      'Volatility moved into the top third of the past year',
      'Volatility left the top third of the past year',
      'In-app notification',
    ]);

    fireEvent.click(screen.getByLabelText('Volatility left the top third of the past year'));
    fireEvent.click(screen.getByLabelText(/Email notification/));
    fireEvent.click(screen.getByRole('button', { name: /create/i }));

    await waitFor(() => expect(createRule).toHaveBeenCalled());
    expect(createRule.mock.calls[0][0]).toEqual({
      coinId: 'bitcoin',
      coinSymbol: 'BTC',
      ruleType: 'RISK_EVENT',
      riskEvents: ['varBreach', 'volatilityHigh'],
      inAppEnabled: true,
      emailEnabled: true,
    });
  });

  it('asks for at least one change', async () => {
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'Risk changes' }));
    for (const box of screen.getAllByRole('checkbox').slice(0, 3)) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /create/i }));

    expect(await screen.findByText('Please choose at least one risk change')).toBeInTheDocument();
    expect(createRule).not.toHaveBeenCalled();
  });

  it('explains why risk changes are unavailable for a coin outside the nightly models', () => {
    renderForm({ riskCovered: false });

    expect(screen.getByRole('button', { name: 'Risk changes' })).toBeDisabled();
    expect(screen.getByText('Risk change alerts cover the coins in the nightly risk models.')).toBeInTheDocument();
  });

  it('allows one risk change alert per coin', () => {
    renderForm({ rules: [riskRule] });

    expect(screen.getByRole('button', { name: 'Risk changes' })).toBeDisabled();
    expect(screen.getByText('You already have a risk change alert for this coin.')).toBeInTheDocument();
  });

  it('updates the changes of an existing risk change alert', async () => {
    renderForm({ rules: [riskRule], existingRule: riskRule });

    expect(screen.queryByText('You already have a risk change alert for this coin.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Volatility moved into the top third of the past year'));
    fireEvent.click(screen.getByRole('button', { name: /update/i }));

    await waitFor(() => expect(updateRule).toHaveBeenCalled());
    expect(updateRule).toHaveBeenCalledWith('rule-456', {
      riskEvents: ['varBreach', 'volatilityHigh'],
      inAppEnabled: true,
      emailEnabled: true,
      isActive: true,
    });
  });
});
