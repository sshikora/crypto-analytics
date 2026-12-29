import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotificationCenter from './NotificationCenter';
import { useNotifications } from '../context/NotificationContext';
import { CrossoverType, Notification } from '../types/notification';

vi.mock('../context/NotificationContext', () => ({
  useNotifications: vi.fn(),
}));

const base = {
  userId: 'user-123',
  coinId: 'bitcoin',
  coinSymbol: 'BTC',
  isRead: false,
  emailSent: true,
  triggeredAt: '2026-08-30T01:05:00Z',
  createdAt: '2026-08-30T01:05:00Z',
};

// BTC after its close on 2026-08-29 in the test fixtures
const riskNotification: Notification = {
  ...base,
  notificationId: 'notification-456',
  ruleId: 'rule-456',
  crossoverType: null,
  maPeriods: [],
  priceAtCrossover: null,
  maValuesAtCrossover: [],
  riskEvents: [
    { kind: 'varBreach', date: '2026-08-29', dayReturn: -0.030492836906176324, valueAtRisk95: 0.02743273159455073 },
    { kind: 'volatilityHigh', date: '2026-08-29', volatilityPercentile: 0.6868327402135231 },
  ],
};

const crossoverNotification: Notification = {
  ...base,
  notificationId: 'notification-123',
  ruleId: 'rule-123',
  crossoverType: CrossoverType.PRICE_BELOW_MA,
  maPeriods: [200],
  priceAtCrossover: 108_250,
  maValuesAtCrossover: [{ period: 200, value: 109_000 }],
  riskEvents: null,
};

function renderCenter(notifications: Notification[]) {
  vi.mocked(useNotifications).mockReturnValue({
    notifications,
    unreadCount: notifications.length,
    isLoading: false,
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  } as never);
  render(
    <MemoryRouter>
      <NotificationCenter onClose={vi.fn()} />
    </MemoryRouter>
  );
}

describe('NotificationCenter', () => {
  it('lists the risk changes in full and links to the Risk tab', () => {
    renderCenter([riskNotification]);

    expect(screen.getByText('Risk changes')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Fell 3.0% on Aug 29, more than its one-day 95% VaR of 2.7%. Losses this large are expected about one day in 20. ' +
          '30-day volatility moved into the top third of the past year (69th percentile).'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/crypto/BTC?tab=risk');
    expect(screen.queryByText(/Price:/)).not.toBeInTheDocument();
  });

  it('keeps the crossover label, price and coin link', () => {
    renderCenter([crossoverNotification]);

    expect(screen.getByText('Price Below MA')).toBeInTheDocument();
    expect(screen.getByText('BTC price crossed below 200-day MA')).toBeInTheDocument();
    expect(screen.getByText('Price: $108,250')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/crypto/BTC');
  });

  it('says where alerts are managed instead of linking to a settings page that does not exist', () => {
    renderCenter([crossoverNotification]);

    expect(screen.getByText("Each coin's alerts are managed on its page.")).toBeInTheDocument();
    expect(screen.queryByText('Manage notification settings')).not.toBeInTheDocument();
  });
});
