import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runRiskEventChecker } from './riskEventChecker';
import { loadMarketRisk } from '../services/riskService';
import { notificationEmailService } from '../services/notificationEmailService';
import { getVerifiedEmail } from '../services/userDirectoryService';
import * as notificationDb from '../db/notificationDynamodb';
import { btcMarket } from '../test/btcMarket';

vi.mock('../services/riskService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/riskService')>()),
  loadMarketRisk: vi.fn(),
}));
vi.mock('../services/notificationEmailService');
vi.mock('../services/userDirectoryService');
vi.mock('../db/notificationDynamodb');

// The run after BTC's close on 2026-08-29, which had a loss beyond the VaR and a move into high volatility
const market = btcMarket('2026-08-29');

const riskRule: notificationDb.NotificationRule = {
  ruleId: 'rule-456',
  userId: 'user-123',
  coinId: 'bitcoin',
  coinSymbol: 'BTC',
  ruleType: 'RISK_EVENT',
  maPeriods: [],
  crossDirection: 'BOTH',
  riskEvents: ['varBreach'],
  inAppEnabled: true,
  emailEnabled: true,
  isActive: true,
  lastSnapshotChecked: '2026-08-29T01:00:40Z',
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z',
};

describe('risk event checker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadMarketRisk).mockResolvedValue(market);
    vi.mocked(notificationDb.claimRuleSnapshot).mockResolvedValue(true);
    vi.mocked(notificationDb.createNotification).mockImplementation(async (input) => ({
      ...input,
      notificationId: 'notification-456',
      createdAt: '2026-08-30T01:05:00Z',
    }));
    vi.mocked(getVerifiedEmail).mockResolvedValue('user@example.com');
  });

  it('notifies and emails once for the changes a rule asked for in the new snapshot', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([riskRule]);

    await expect(runRiskEventChecker()).resolves.toBe(1);

    expect(notificationDb.claimRuleSnapshot).toHaveBeenCalledWith('rule-456', market.computedAt, true);
    const notification = vi.mocked(notificationDb.createNotification).mock.calls[0][0];
    expect(notification.riskEvents!.map(e => e.kind)).toEqual(['varBreach']);
    expect(notificationEmailService.sendRiskEventAlert).toHaveBeenCalledWith(
      'user@example.com',
      'user-123',
      expect.objectContaining({ notificationId: 'notification-456' })
    );
  });

  it('records a snapshot with nothing to report without notifying', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([{ ...riskRule, riskEvents: ['volatilityEased'] }]);

    await expect(runRiskEventChecker()).resolves.toBe(0);

    expect(notificationDb.claimRuleSnapshot).toHaveBeenCalledWith('rule-456', market.computedAt, false);
    expect(notificationDb.createNotification).not.toHaveBeenCalled();
  });

  it('skips crossover rules, rules that handled this snapshot and rules created after it, without writing', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([
      { ...riskRule, ruleType: 'PRICE_MA_CROSSOVER', maPeriods: [200], lastSnapshotChecked: undefined },
      { ...riskRule, lastSnapshotChecked: market.computedAt },
      { ...riskRule, lastSnapshotChecked: undefined, createdAt: '2026-08-30T09:00:00Z' },
    ]);

    await runRiskEventChecker();

    expect(notificationDb.claimRuleSnapshot).not.toHaveBeenCalled();
  });

  it('checks a new rule against the first snapshot computed after it was created', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([
      { ...riskRule, lastSnapshotChecked: undefined, createdAt: '2026-08-29T18:00:00Z' },
    ]);

    await expect(runRiskEventChecker()).resolves.toBe(1);
  });

  it('leaves the snapshot to the checker that claimed it first', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([riskRule]);
    vi.mocked(notificationDb.claimRuleSnapshot).mockResolvedValue(false);

    await expect(runRiskEventChecker()).resolves.toBe(0);
    expect(notificationDb.createNotification).not.toHaveBeenCalled();
  });

  it('notifies in the app only when email is off or the address is unverified', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([
      { ...riskRule, emailEnabled: false },
      { ...riskRule, ruleId: 'rule-789' },
    ]);
    vi.mocked(getVerifiedEmail).mockResolvedValue(null);

    await expect(runRiskEventChecker()).resolves.toBe(2);
    expect(getVerifiedEmail).toHaveBeenCalledTimes(1);
    expect(notificationEmailService.sendRiskEventAlert).not.toHaveBeenCalled();
  });

  it('goes on to the next rule when one fails', async () => {
    vi.mocked(notificationDb.getAllActiveRules).mockResolvedValue([riskRule, { ...riskRule, ruleId: 'rule-789' }]);
    vi.mocked(notificationDb.claimRuleSnapshot).mockRejectedValueOnce(new Error('throttled'));

    await expect(runRiskEventChecker()).resolves.toBe(1);
  });

  it('does nothing without a current snapshot', async () => {
    vi.mocked(loadMarketRisk).mockResolvedValue(null);

    await expect(runRiskEventChecker()).resolves.toBe(0);
    expect(notificationDb.getAllActiveRules).not.toHaveBeenCalled();
  });
});
