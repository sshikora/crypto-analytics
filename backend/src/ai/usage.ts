import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodb } from '../db/dynamodb';

export const DAILY_QUESTION_LIMIT = 20;
const KEEP_DAYS = 7;

// Questions asked per user per UTC day, so the daily limit resets at midnight UTC
export interface UsageStore {
  used(userId: string, day: string): Promise<number>;
  // Counts one question and returns true, or returns false once the user has reached the limit
  take(userId: string, day: string, limit: number): Promise<boolean>;
}

const tableName = () => process.env.DYNAMODB_AGENT_USAGE_TABLE;

export const dynamoUsage: UsageStore = {
  async used(userId, day) {
    const result = await dynamodb.send(new GetCommand({ TableName: tableName(), Key: { userId, day } }));
    return (result.Item?.questions as number | undefined) ?? 0;
  },

  // One conditional update, so two questions sent at once can't both slip under the limit
  async take(userId, day, limit) {
    try {
      await dynamodb.send(
        new UpdateCommand({
          TableName: tableName(),
          Key: { userId, day },
          UpdateExpression: 'ADD questions :one SET expiresAt = if_not_exists(expiresAt, :expiresAt)',
          ConditionExpression: 'attribute_not_exists(questions) OR questions < :limit',
          ExpressionAttributeValues: {
            ':one': 1,
            ':limit': limit,
            ':expiresAt': Math.floor(Date.now() / 1000) + KEEP_DAYS * 86_400,
          },
        })
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  },
};
