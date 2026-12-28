import { describe, expect, it } from 'vitest';
import { describeRiskEvent, riskEventsForRule, riskEventSubject } from './riskEventAlerts';
import { btcMarket } from '../test/btcMarket';
import type { NotificationRule } from '../db/notificationDynamodb';

const rule: NotificationRule = {
  ruleId: 'rule-456',
  userId: 'user-123',
  coinId: 'bitcoin',
  coinSymbol: 'BTC',
  ruleType: 'RISK_EVENT',
  maPeriods: [],
  crossDirection: 'BOTH',
  riskEvents: ['varBreach', 'volatilityHigh', 'volatilityEased'],
  inAppEnabled: true,
  emailEnabled: true,
  isActive: true,
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z',
};

describe('riskEventsForRule', () => {
  it('reports the changes the rule asked for, with the figures behind each', () => {
    // On 2026-08-29 BTC fell beyond its VaR as its volatility moved into the top third
    const market = btcMarket('2026-08-29');
    const row = market.rows[0];

    expect(riskEventsForRule(rule, market)).toEqual([
      { kind: 'varBreach', date: '2026-08-29', dayReturn: row.lastDayReturn, valueAtRisk95: row.lastDayValueAtRisk95 },
      { kind: 'volatilityHigh', date: '2026-08-29', volatilityPercentile: row.regime!.volatilityPercentile },
    ]);
    expect(row.lastDayReturn!).toBeLessThan(-row.lastDayValueAtRisk95!);
  });

  it('leaves out changes the rule did not ask for and other coins', () => {
    const market = btcMarket('2026-08-29');

    expect(riskEventsForRule({ ...rule, riskEvents: ['volatilityEased'] }, market)).toEqual([]);
    expect(riskEventsForRule({ ...rule, coinId: 'ethereum' }, market)).toEqual([]);
  });

  it('reports volatility leaving the top third', () => {
    expect(riskEventsForRule(rule, btcMarket('2026-09-20')).map(e => e.kind)).toEqual(['volatilityEased']);
  });
});

describe('risk change wording', () => {
  const [breach, volatility] = riskEventsForRule(rule, btcMarket('2026-08-29'));

  it('describes each change in a sentence', () => {
    expect(describeRiskEvent(breach)).toBe(
      'Fell 3.0% on Aug 29, more than its one-day 95% VaR of 2.7%. Losses this large are expected about one day in 20.'
    );
    expect(describeRiskEvent(volatility)).toBe('30-day volatility moved into the top third of the past year (69th percentile).');
    expect(describeRiskEvent({ ...volatility, kind: 'volatilityEased', volatilityPercentile: 0.66 })).toBe(
      '30-day volatility left the top third of the past year (66th percentile).'
    );
  });

  it('names the change in the subject, or counts them when there are several', () => {
    expect(riskEventSubject('btc', [breach])).toBe('BTC lost more than its one-day 95% VaR');
    expect(riskEventSubject('btc', [volatility])).toBe('BTC volatility moved into the top third of the past year');
    expect(riskEventSubject('btc', [{ ...volatility, kind: 'volatilityEased' }])).toBe(
      'BTC volatility left the top third of the past year'
    );
    expect(riskEventSubject('btc', [breach, volatility])).toBe('2 risk changes for BTC overnight');
  });
});
