import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import NotificationRuleForm from './NotificationRuleForm';
import { useNotifications } from '../context/NotificationContext';

vi.mock('../context/NotificationContext', () => ({
  useNotifications: vi.fn(),
}));
vi.mock('../services/analytics', () => ({ track: vi.fn() }));

const createRule = vi.fn();

function renderForm() {
  vi.mocked(useNotifications).mockReturnValue({
    createRule,
    updateRule: vi.fn(),
    getRulesForCoin: () => [],
  } as never);
  render(<NotificationRuleForm coinId="bitcoin" coinSymbol="BTC" onClose={vi.fn()} />);
}

function pressed(): string[] {
  return screen
    .getAllByRole('button', { pressed: true })
    .map(button => button.textContent ?? '');
}

describe('NotificationRuleForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createRule.mockResolvedValue(undefined);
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
});
