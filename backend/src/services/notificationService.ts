import {
  NotificationRule,
  NotificationRuleType,
  Notification,
  CreateNotificationRuleInput,
  UpdateNotificationRuleInput,
  createNotificationRule,
  getNotificationRule,
  updateNotificationRule,
  deleteNotificationRule,
  getNotificationRulesByUser,
  getNotificationRulesByUserAndCoin,
  countUserRulesForCoin,
  createNotification,
  getNotification,
  getUserNotifications,
  updateNotificationReadStatus,
  markAllUserNotificationsAsRead,
  getUnreadNotificationCount,
  RiskEvent,
  RiskEventKind,
  RISK_EVENT_KINDS,
  CrossDirection,
} from '../db/notificationDynamodb';
import { CrossoverResult } from './crossoverDetectionService';
import { getMarketRisk } from './riskService';

// Risk change rules come without periods or a direction; crossover rules without risk changes
export type NewRuleInput = Omit<CreateNotificationRuleInput, 'userId' | 'maPeriods' | 'crossDirection'> & {
  maPeriods?: number[];
  crossDirection?: CrossDirection;
};

// Constants
const MAX_RULES_PER_COIN = 3;
const MAX_MA_PERIODS_PER_RULE = 4;

// Validation errors
export class NotificationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotificationValidationError';
  }
}

export class NotificationNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotificationNotFoundError';
  }
}

export class NotificationAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotificationAuthorizationError';
  }
}

function validateRiskEvents(riskEvents: RiskEventKind[] | undefined): void {
  if (!riskEvents || riskEvents.length === 0) {
    throw new NotificationValidationError('Choose at least one risk change');
  }
  if (riskEvents.some(kind => !RISK_EVENT_KINDS.includes(kind)) || new Set(riskEvents).size !== riskEvents.length) {
    throw new NotificationValidationError('Unknown or repeated risk change');
  }
}

function validateMaPeriods(ruleType: NotificationRuleType, maPeriods: number[]): void {
  if (maPeriods.length === 0) {
    throw new NotificationValidationError('At least one MA period is required');
  }

  if (maPeriods.length > MAX_MA_PERIODS_PER_RULE) {
    throw new NotificationValidationError(
      `Maximum ${MAX_MA_PERIODS_PER_RULE} MA periods allowed per rule`
    );
  }

  for (const period of maPeriods) {
    if (!Number.isInteger(period) || period < 1 || period > 365) {
      throw new NotificationValidationError(
        'MA periods must be integers between 1 and 365'
      );
    }
  }

  if (ruleType === 'MA_CROSSOVER' && maPeriods.length < 2) {
    throw new NotificationValidationError(
      'MA crossover requires at least 2 MA periods'
    );
  }

  // The price is compared with a single average
  if (ruleType === 'PRICE_MA_CROSSOVER' && maPeriods.length !== 1) {
    throw new NotificationValidationError('Price crossover takes exactly 1 MA period');
  }
}

function validateRuleInput(input: CreateNotificationRuleInput): void {
  if (input.ruleType === 'RISK_EVENT') {
    validateRiskEvents(input.riskEvents);
  } else {
    validateMaPeriods(input.ruleType, input.maPeriods);
  }

  if (!input.inAppEnabled && !input.emailEnabled) {
    throw new NotificationValidationError(
      'At least one notification channel (in-app or email) must be enabled'
    );
  }
}

/**
 * Service for managing notification rules
 */
export const notificationService = {
  /**
   * Create a new notification rule
   */
  async createRule(userId: string, input: NewRuleInput): Promise<NotificationRule> {
    const isRisk = input.ruleType === 'RISK_EVENT';
    const fullInput: CreateNotificationRuleInput = {
      ...input,
      userId,
      maPeriods: isRisk ? [] : input.maPeriods ?? [],
      crossDirection: isRisk ? 'BOTH' : input.crossDirection ?? 'BOTH',
      riskEvents: isRisk ? input.riskEvents : undefined,
    };

    validateRuleInput(fullInput);

    if (isRisk) {
      const market = await getMarketRisk();
      if (!market?.rows.some(row => row.coinId === input.coinId)) {
        throw new NotificationValidationError('Risk change alerts cover only the coins in the nightly models');
      }
      // One per coin, so a coin's changes arrive in a single email each night
      const existing = await getNotificationRulesByUserAndCoin(userId, input.coinId);
      if (existing.some(rule => rule.ruleType === 'RISK_EVENT')) {
        throw new NotificationValidationError('You already have a risk change alert for this coin');
      }
    }

    // Check rule limit per coin
    const existingCount = await countUserRulesForCoin(userId, input.coinId);
    if (existingCount >= MAX_RULES_PER_COIN) {
      throw new NotificationValidationError(
        `Maximum ${MAX_RULES_PER_COIN} notification rules allowed per coin`
      );
    }

    // Create the rule
    const rule = await createNotificationRule(fullInput);
    console.log(`[NotificationService] Created rule ${rule.ruleId} for user ${userId}`);

    return rule;
  },

  /**
   * Update an existing notification rule
   */
  async updateRule(
    userId: string,
    ruleId: string,
    updates: UpdateNotificationRuleInput
  ): Promise<NotificationRule> {
    // Get the rule and verify ownership
    const rule = await getNotificationRule(ruleId);
    if (!rule) {
      throw new NotificationNotFoundError('Notification rule not found');
    }

    if (rule.userId !== userId) {
      throw new NotificationAuthorizationError('Not authorized to update this rule');
    }

    if (rule.ruleType === 'RISK_EVENT') {
      if (updates.maPeriods) {
        throw new NotificationValidationError('Risk change alerts have no MA periods');
      }
      if (updates.riskEvents) validateRiskEvents(updates.riskEvents);
    } else {
      if (updates.riskEvents) {
        throw new NotificationValidationError('Only risk change alerts take risk changes');
      }
      if (updates.maPeriods) validateMaPeriods(rule.ruleType, updates.maPeriods);
    }

    // Update the rule
    const updatedRule = await updateNotificationRule(ruleId, updates);
    if (!updatedRule) {
      throw new NotificationNotFoundError('Failed to update notification rule');
    }

    console.log(`[NotificationService] Updated rule ${ruleId}`);
    return updatedRule;
  },

  /**
   * Delete a notification rule
   */
  async deleteRule(userId: string, ruleId: string): Promise<void> {
    // Get the rule and verify ownership
    const rule = await getNotificationRule(ruleId);
    if (!rule) {
      throw new NotificationNotFoundError('Notification rule not found');
    }

    if (rule.userId !== userId) {
      throw new NotificationAuthorizationError('Not authorized to delete this rule');
    }

    await deleteNotificationRule(ruleId);
    console.log(`[NotificationService] Deleted rule ${ruleId}`);
  },

  /**
   * Get all notification rules for a user
   */
  async getUserRules(userId: string, coinId?: string): Promise<NotificationRule[]> {
    if (coinId) {
      return getNotificationRulesByUserAndCoin(userId, coinId);
    }
    return getNotificationRulesByUser(userId);
  },

  /**
   * Get a single notification rule
   */
  async getRule(userId: string, ruleId: string): Promise<NotificationRule> {
    const rule = await getNotificationRule(ruleId);
    if (!rule) {
      throw new NotificationNotFoundError('Notification rule not found');
    }

    if (rule.userId !== userId) {
      throw new NotificationAuthorizationError('Not authorized to view this rule');
    }

    return rule;
  },

  /**
   * Create a notification from a detected crossover
   */
  async createFromCrossover(
    rule: NotificationRule,
    crossover: CrossoverResult
  ): Promise<Notification> {
    const notification = await createNotification({
      userId: rule.userId,
      ruleId: rule.ruleId,
      coinId: crossover.coinId,
      coinSymbol: crossover.coinSymbol,
      crossoverType: crossover.type,
      maPeriods: crossover.maPeriods,
      priceAtCrossover: crossover.priceAtCrossover,
      maValuesAtCrossover: crossover.maValues,
      isRead: false,
      emailSent: false,
      triggeredAt: crossover.triggeredAt,
    });

    console.log(
      `[NotificationService] Created notification ${notification.notificationId} ` +
      `for ${crossover.coinSymbol} ${crossover.type}`
    );

    return notification;
  },

  async createFromRiskEvents(rule: NotificationRule, riskEvents: RiskEvent[], triggeredAt: string): Promise<Notification> {
    return createNotification({
      userId: rule.userId,
      ruleId: rule.ruleId,
      coinId: rule.coinId,
      coinSymbol: rule.coinSymbol,
      maPeriods: [],
      maValuesAtCrossover: {},
      riskEvents,
      isRead: false,
      emailSent: false,
      triggeredAt,
    });
  },

  /**
   * Get notifications for a user
   */
  async getUserNotifications(
    userId: string,
    options?: { limit?: number; unreadOnly?: boolean }
  ): Promise<Notification[]> {
    return getUserNotifications(userId, options);
  },

  /**
   * Mark a notification as read
   */
  async markAsRead(userId: string, notificationId: string): Promise<Notification> {
    const notification = await getNotification(notificationId);
    if (!notification) {
      throw new NotificationNotFoundError('Notification not found');
    }

    if (notification.userId !== userId) {
      throw new NotificationAuthorizationError('Not authorized to update this notification');
    }

    const updated = await updateNotificationReadStatus(notificationId, true);
    if (!updated) {
      throw new NotificationNotFoundError('Failed to update notification');
    }

    return updated;
  },

  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(userId: string): Promise<void> {
    await markAllUserNotificationsAsRead(userId);
    console.log(`[NotificationService] Marked all notifications as read for user ${userId}`);
  },

  /**
   * Get unread notification count
   */
  async getUnreadCount(userId: string): Promise<number> {
    return getUnreadNotificationCount(userId);
  },

  /**
   * Get notification by ID (with authorization check)
   */
  async getNotification(userId: string, notificationId: string): Promise<Notification> {
    const notification = await getNotification(notificationId);
    if (!notification) {
      throw new NotificationNotFoundError('Notification not found');
    }

    if (notification.userId !== userId) {
      throw new NotificationAuthorizationError('Not authorized to view this notification');
    }

    return notification;
  },
};

export default notificationService;
