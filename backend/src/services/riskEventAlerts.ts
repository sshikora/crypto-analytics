import type { MarketRisk } from './riskService';
import type { NotificationRule, RiskEvent, RiskEventKind } from '../db/notificationDynamodb';

export function riskEventsForRule(rule: NotificationRule, market: MarketRisk): RiskEvent[] {
  const row = market.rows.find(r => r.coinId === rule.coinId);
  if (!row) return [];
  const wanted = new Set<string>(rule.riskEvents ?? []);

  return market.events
    .filter(event => event.coinId === rule.coinId && wanted.has(event.kind))
    .map(({ kind }) => {
      const event: RiskEvent = { kind: kind as RiskEventKind, date: row.asOf };
      if (kind === 'varBreach') {
        event.dayReturn = row.lastDayReturn!;
        event.valueAtRisk95 = row.lastDayValueAtRisk95!;
      } else if (row.regime) {
        event.volatilityPercentile = row.regime.volatilityPercentile;
      }
      return event;
    });
}

function percent(fraction: number): string {
  return `${(Math.abs(fraction) * 100).toFixed(1)}%`;
}

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

function shortDate(isoDate: string): string {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function describeRiskEvent(event: RiskEvent): string {
  const percentile = event.volatilityPercentile != null
    ? ` (${ordinal(Math.round(event.volatilityPercentile * 100))} percentile)`
    : '';
  switch (event.kind) {
    case 'varBreach':
      return `Fell ${percent(event.dayReturn!)} on ${shortDate(event.date)}, more than its one-day 95% VaR of ` +
        `${percent(event.valueAtRisk95!)}. Losses this large are expected about one day in 20.`;
    case 'volatilityHigh':
      return `30-day volatility moved into the top third of the past year${percentile}.`;
    case 'volatilityEased':
      return `30-day volatility left the top third of the past year${percentile}.`;
  }
}

export function riskEventSubject(symbol: string, events: RiskEvent[]): string {
  const coin = symbol.toUpperCase();
  if (events.length > 1) return `${events.length} risk changes for ${coin} overnight`;
  switch (events[0].kind) {
    case 'varBreach':
      return `${coin} lost more than its one-day 95% VaR`;
    case 'volatilityHigh':
      return `${coin} volatility moved into the top third of the past year`;
    case 'volatilityEased':
      return `${coin} volatility left the top third of the past year`;
  }
}
