export enum NotificationRuleType {
  MA_CROSSOVER = 'MA_CROSSOVER',
  PRICE_MA_CROSSOVER = 'PRICE_MA_CROSSOVER',
  RISK_EVENT = 'RISK_EVENT',
}

export type RiskEventKind = 'varBreach' | 'volatilityHigh' | 'volatilityEased';

export interface RiskEvent {
  kind: RiskEventKind;
  date: string;
  dayReturn?: number | null;
  valueAtRisk95?: number | null;
  volatilityPercentile?: number | null;
}

export enum CrossDirection {
  ABOVE = 'ABOVE',
  BELOW = 'BELOW',
  BOTH = 'BOTH',
}

export enum CrossoverType {
  GOLDEN_CROSS = 'GOLDEN_CROSS',
  DEATH_CROSS = 'DEATH_CROSS',
  PRICE_ABOVE_MA = 'PRICE_ABOVE_MA',
  PRICE_BELOW_MA = 'PRICE_BELOW_MA',
}

export interface NotificationRule {
  ruleId: string;
  userId: string;
  coinId: string;
  coinSymbol: string;
  ruleType: NotificationRuleType;
  maPeriods: number[];
  crossDirection: CrossDirection;
  riskEvents?: RiskEventKind[] | null;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  isActive: boolean;
  lastTriggeredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MAValue {
  period: number;
  value: number;
}

export interface Notification {
  notificationId: string;
  userId: string;
  ruleId: string;
  coinId: string;
  coinSymbol: string;
  // Null on risk change notifications, which carry riskEvents instead
  crossoverType: CrossoverType | null;
  maPeriods: number[];
  priceAtCrossover: number | null;
  maValuesAtCrossover: MAValue[];
  riskEvents?: RiskEvent[] | null;
  isRead: boolean;
  emailSent: boolean;
  triggeredAt: string;
  createdAt: string;
}

export interface CreateNotificationRuleInput {
  coinId: string;
  coinSymbol: string;
  ruleType: NotificationRuleType;
  maPeriods?: number[];
  crossDirection?: CrossDirection;
  riskEvents?: RiskEventKind[];
  inAppEnabled: boolean;
  emailEnabled: boolean;
}

export interface UpdateNotificationRuleInput {
  maPeriods?: number[];
  riskEvents?: RiskEventKind[];
  crossDirection?: CrossDirection;
  inAppEnabled?: boolean;
  emailEnabled?: boolean;
  isActive?: boolean;
}
