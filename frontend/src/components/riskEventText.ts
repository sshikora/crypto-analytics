import { format, parseISO } from 'date-fns';
import type { Notification, RiskEvent, RiskEventKind } from '@/types/notification';

export function percent(fraction: number): string {
  return `${(Math.abs(fraction) * 100).toFixed(1)}%`;
}

export function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export const RISK_EVENT_LABELS: Record<RiskEventKind, string> = {
  varBreach: 'Lost more than its one-day 95% VaR',
  volatilityHigh: 'Volatility moved into the top third of the past year',
  volatilityEased: 'Volatility left the top third of the past year',
};

// Same wording as the alert email
export function describeRiskEvent(event: RiskEvent): string {
  const percentile = event.volatilityPercentile != null
    ? ` (${ordinal(Math.round(event.volatilityPercentile * 100))} percentile)`
    : '';
  switch (event.kind) {
    case 'varBreach':
      return `Fell ${percent(event.dayReturn!)} on ${format(parseISO(event.date), 'MMM d')}, more than its one-day 95% VaR of ` +
        `${percent(event.valueAtRisk95!)}. Losses this large are expected about one day in 20.`;
    case 'volatilityHigh':
      return `30-day volatility moved into the top third of the past year${percentile}.`;
    case 'volatilityEased':
      return `30-day volatility left the top third of the past year${percentile}.`;
  }
}

export const RISK_NOTIFICATION_LABEL = 'Risk changes';

export function riskNotificationMessage(notification: Notification): string {
  return (notification.riskEvents ?? []).map(describeRiskEvent).join(' ');
}

// Risk changes open the coin's Risk tab, crossovers its overview
export function notificationLink(notification: Notification): string {
  const page = `/crypto/${notification.coinSymbol.toUpperCase()}`;
  return notification.riskEvents?.length ? `${page}?tab=risk` : page;
}
