import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand,
  UpdateCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import { v4 as uuidv4 } from 'uuid';

// Lazy initialization to ensure env vars are loaded after dotenv.config()
let _client: DynamoDBClient | null = null;
let _dynamodb: DynamoDBDocumentClient | null = null;

function getClient(): DynamoDBClient {
  if (!_client) {
    _client = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
  }
  return _client;
}

function getDynamoDB(): DynamoDBDocumentClient {
  if (!_dynamodb) {
    _dynamodb = DynamoDBDocumentClient.from(getClient());
  }
  return _dynamodb;
}

// Table name getters - read env vars at runtime, not at module load time
function getRulesTable(): string {
  return process.env.DYNAMODB_NOTIFICATION_RULES_TABLE || 'crypto-analytics-production-notification-rules';
}

function getNotificationsTable(): string {
  return process.env.DYNAMODB_NOTIFICATIONS_TABLE || 'crypto-analytics-production-notifications';
}



// Types
export type NotificationRuleType = 'MA_CROSSOVER' | 'PRICE_MA_CROSSOVER' | 'RISK_EVENT';
export type CrossDirection = 'ABOVE' | 'BELOW' | 'BOTH';
export type CrossoverType = 'GOLDEN_CROSS' | 'DEATH_CROSS' | 'PRICE_ABOVE_MA' | 'PRICE_BELOW_MA';
export type RiskEventKind = 'varBreach' | 'volatilityHigh' | 'volatilityEased';
export const RISK_EVENT_KINDS: RiskEventKind[] = ['varBreach', 'volatilityHigh', 'volatilityEased'];

export interface RiskEvent {
  kind: RiskEventKind;
  date: string;
  dayReturn?: number;
  valueAtRisk95?: number;
  volatilityPercentile?: number;
}

export interface NotificationRule {
  ruleId: string;
  userId: string;
  coinId: string;
  coinSymbol: string;
  ruleType: NotificationRuleType;
  maPeriods: number[];
  crossDirection: CrossDirection;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  isActive: boolean;
  lastTriggeredAt?: string;
  lastCrossoverState?: string; // Track last known state to detect new crossovers
  // RISK_EVENT rules only; maPeriods is empty and crossDirection BOTH
  riskEvents?: RiskEventKind[];
  lastSnapshotChecked?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Notification {
  notificationId: string;
  userId: string;
  ruleId: string;
  coinId: string;
  coinSymbol: string;
  // A notification carries either a crossover or riskEvents
  crossoverType?: CrossoverType;
  maPeriods: number[];
  priceAtCrossover?: number;
  maValuesAtCrossover: Record<string, number>;
  riskEvents?: RiskEvent[];
  isRead: boolean;
  emailSent: boolean;
  triggeredAt: string;
  createdAt: string;
}

export interface CreateNotificationRuleInput {
  userId: string;
  coinId: string;
  coinSymbol: string;
  ruleType: NotificationRuleType;
  maPeriods: number[];
  crossDirection: CrossDirection;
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
  lastTriggeredAt?: string;
  lastCrossoverState?: string;
}

// ==================== Notification Rules ====================

export async function createNotificationRule(input: CreateNotificationRuleInput): Promise<NotificationRule> {
  const now = new Date().toISOString();
  const rule: NotificationRule = {
    ruleId: uuidv4(),
    userId: input.userId,
    coinId: input.coinId,
    coinSymbol: input.coinSymbol,
    ruleType: input.ruleType,
    maPeriods: input.maPeriods,
    crossDirection: input.crossDirection,
    ...(input.riskEvents && { riskEvents: input.riskEvents }),
    inAppEnabled: input.inAppEnabled,
    emailEnabled: input.emailEnabled,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  await getDynamoDB().send(
    new PutCommand({
      TableName: getRulesTable(),
      Item: rule,
    })
  );

  return rule;
}

export async function getNotificationRule(ruleId: string): Promise<NotificationRule | null> {
  const result = await getDynamoDB().send(
    new GetCommand({
      TableName: getRulesTable(),
      Key: { ruleId },
    })
  );

  return (result.Item as NotificationRule) || null;
}

export async function updateNotificationRule(
  ruleId: string,
  updates: UpdateNotificationRuleInput
): Promise<NotificationRule | null> {
  const updateExpressions: string[] = [];
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, any> = {};

  // Build update expression dynamically
  Object.entries(updates).forEach(([key, value]) => {
    if (value !== undefined) {
      updateExpressions.push(`#${key} = :${key}`);
      expressionAttributeNames[`#${key}`] = key;
      expressionAttributeValues[`:${key}`] = value;
    }
  });

  // Always update updatedAt
  updateExpressions.push('#updatedAt = :updatedAt');
  expressionAttributeNames['#updatedAt'] = 'updatedAt';
  expressionAttributeValues[':updatedAt'] = new Date().toISOString();

  const result = await getDynamoDB().send(
    new UpdateCommand({
      TableName: getRulesTable(),
      Key: { ruleId },
      UpdateExpression: `SET ${updateExpressions.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ReturnValues: 'ALL_NEW',
    })
  );

  return (result.Attributes as NotificationRule) || null;
}

// Two checkers can run at once while a deploy overlaps tasks. The write succeeds only if the rule still has the state
// this checker read, so exactly one of them records (and reports) a crossover.
export async function claimRuleTrigger(
  ruleId: string,
  previousState: string | undefined,
  newState: string,
  triggeredAt: string
): Promise<boolean> {
  const values: Record<string, string> = { ':newState': newState, ':triggeredAt': triggeredAt };
  let stateCondition = 'attribute_not_exists(lastCrossoverState)';
  if (previousState !== undefined) {
    stateCondition = 'lastCrossoverState = :previousState';
    values[':previousState'] = previousState;
  }

  try {
    await getDynamoDB().send(
      new UpdateCommand({
        TableName: getRulesTable(),
        Key: { ruleId },
        UpdateExpression: 'SET lastCrossoverState = :newState, lastTriggeredAt = :triggeredAt, updatedAt = :triggeredAt',
        ConditionExpression: `attribute_exists(ruleId) AND ${stateCondition}`,
        ExpressionAttributeValues: values,
      })
    );
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') {
      return false;
    }
    throw error;
  }
}

// Each nightly snapshot is handled once per rule, by whichever checker records it first. A rule created after the
// snapshot was computed waits for the next one, so it never reports events from before it existed.
export async function claimRuleSnapshot(ruleId: string, computedAt: string, triggered: boolean): Promise<boolean> {
  const values: Record<string, string> = { ':computedAt': computedAt, ':now': new Date().toISOString() };
  let update = 'SET lastSnapshotChecked = :computedAt, updatedAt = :now';
  if (triggered) update += ', lastTriggeredAt = :now';

  try {
    await getDynamoDB().send(
      new UpdateCommand({
        TableName: getRulesTable(),
        Key: { ruleId },
        UpdateExpression: update,
        ConditionExpression:
          'attribute_exists(ruleId) AND (lastSnapshotChecked < :computedAt OR ' +
          '(attribute_not_exists(lastSnapshotChecked) AND createdAt < :computedAt))',
        ExpressionAttributeValues: values,
      })
    );
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') {
      return false;
    }
    throw error;
  }
}

export async function deleteNotificationRule(ruleId: string): Promise<void> {
  await getDynamoDB().send(
    new DeleteCommand({
      TableName: getRulesTable(),
      Key: { ruleId },
    })
  );
}

export async function getNotificationRulesByUser(userId: string): Promise<NotificationRule[]> {
  const result = await getDynamoDB().send(
    new QueryCommand({
      TableName: getRulesTable(),
      IndexName: 'userId-index',
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: {
        ':userId': userId,
      },
    })
  );

  return (result.Items as NotificationRule[]) || [];
}

export async function getNotificationRulesByUserAndCoin(
  userId: string,
  coinId: string
): Promise<NotificationRule[]> {
  const rules = await getNotificationRulesByUser(userId);
  return rules.filter((rule) => rule.coinId === coinId);
}

export async function countUserRulesForCoin(userId: string, coinId: string): Promise<number> {
  const rules = await getNotificationRulesByUserAndCoin(userId, coinId);
  return rules.length;
}

export async function getAllActiveRules(): Promise<NotificationRule[]> {
  const result = await getDynamoDB().send(
    new ScanCommand({
      TableName: getRulesTable(),
      FilterExpression: 'isActive = :isActive',
      ExpressionAttributeValues: {
        ':isActive': true,
      },
    })
  );

  return (result.Items as NotificationRule[]) || [];
}

// ==================== Notifications ====================

export async function createNotification(input: Omit<Notification, 'notificationId' | 'createdAt'>): Promise<Notification> {
  const notification: Notification = {
    ...input,
    notificationId: uuidv4(),
    createdAt: new Date().toISOString(),
  };

  await getDynamoDB().send(
    new PutCommand({
      TableName: getNotificationsTable(),
      Item: notification,
    })
  );

  return notification;
}

export async function getNotification(notificationId: string): Promise<Notification | null> {
  const result = await getDynamoDB().send(
    new GetCommand({
      TableName: getNotificationsTable(),
      Key: { notificationId },
    })
  );

  return (result.Item as Notification) || null;
}

export async function getUserNotifications(
  userId: string,
  options?: { limit?: number; unreadOnly?: boolean }
): Promise<Notification[]> {
  let filterExpression = 'userId = :userId';
  const expressionAttributeValues: Record<string, any> = {
    ':userId': userId,
  };

  if (options?.unreadOnly) {
    filterExpression += ' AND isRead = :isRead';
    expressionAttributeValues[':isRead'] = false;
  }

  const result = await getDynamoDB().send(
    new QueryCommand({
      TableName: getNotificationsTable(),
      IndexName: 'userId-createdAt-index',
      KeyConditionExpression: 'userId = :userId',
      FilterExpression: options?.unreadOnly ? 'isRead = :isRead' : undefined,
      ExpressionAttributeValues: expressionAttributeValues,
      ScanIndexForward: false, // Most recent first
      Limit: options?.limit || 50,
    })
  );

  return (result.Items as Notification[]) || [];
}

export async function updateNotificationReadStatus(
  notificationId: string,
  isRead: boolean
): Promise<Notification | null> {
  const result = await getDynamoDB().send(
    new UpdateCommand({
      TableName: getNotificationsTable(),
      Key: { notificationId },
      UpdateExpression: 'SET isRead = :isRead',
      ExpressionAttributeValues: {
        ':isRead': isRead,
      },
      ReturnValues: 'ALL_NEW',
    })
  );

  return (result.Attributes as Notification) || null;
}

export async function markNotificationEmailSent(notificationId: string): Promise<void> {
  await getDynamoDB().send(
    new UpdateCommand({
      TableName: getNotificationsTable(),
      Key: { notificationId },
      UpdateExpression: 'SET emailSent = :emailSent',
      ExpressionAttributeValues: {
        ':emailSent': true,
      },
    })
  );
}

export async function markAllUserNotificationsAsRead(userId: string): Promise<void> {
  const notifications = await getUserNotifications(userId, { unreadOnly: true });

  // Update each notification (batch would be better for production)
  await Promise.all(
    notifications.map((notification) =>
      updateNotificationReadStatus(notification.notificationId, true)
    )
  );
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const result = await getDynamoDB().send(
    new QueryCommand({
      TableName: getNotificationsTable(),
      IndexName: 'userId-createdAt-index',
      KeyConditionExpression: 'userId = :userId',
      FilterExpression: 'isRead = :isRead',
      ExpressionAttributeValues: {
        ':userId': userId,
        ':isRead': false,
      },
      Select: 'COUNT',
    })
  );

  return result.Count || 0;
}
