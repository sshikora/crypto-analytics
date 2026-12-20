import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { dynamodb } from '../db/dynamodb';
import { dynamoUsage } from './usage';

vi.mock('../db/dynamodb', () => ({ dynamodb: { send: vi.fn() } }));

describe('dynamoUsage', () => {
  beforeEach(() => {
    vi.mocked(dynamodb.send).mockReset();
    process.env.DYNAMODB_AGENT_USAGE_TABLE = 'agent-usage';
  });

  it('counts a question with one conditional update keyed by user and day', async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({} as never);

    expect(await dynamoUsage.take('user-1', '2026-12-12', 20)).toBe(true);

    const input = vi.mocked(dynamodb.send).mock.calls[0][0].input as any;
    expect(input.TableName).toBe('agent-usage');
    expect(input.Key).toEqual({ userId: 'user-1', day: '2026-12-12' });
    expect(input.ConditionExpression).toBe('attribute_not_exists(questions) OR questions < :limit');
    expect(input.ExpressionAttributeValues[':limit']).toBe(20);
    expect(input.ExpressionAttributeValues[':expiresAt']).toBeGreaterThan(Date.now() / 1000);
  });

  it('refuses once the limit is reached', async () => {
    vi.mocked(dynamodb.send).mockRejectedValue(new ConditionalCheckFailedException({ message: 'no', $metadata: {} }) as never);

    expect(await dynamoUsage.take('user-1', '2026-12-12', 20)).toBe(false);
  });

  it('passes other errors on', async () => {
    vi.mocked(dynamodb.send).mockRejectedValue(new Error('throttled') as never);

    await expect(dynamoUsage.take('user-1', '2026-12-12', 20)).rejects.toThrow('throttled');
  });

  it('reads a day with no questions as zero', async () => {
    vi.mocked(dynamodb.send).mockResolvedValueOnce({} as never).mockResolvedValueOnce({ Item: { questions: 7 } } as never);

    expect(await dynamoUsage.used('user-1', '2026-12-12')).toBe(0);
    expect(await dynamoUsage.used('user-1', '2026-12-12')).toBe(7);
  });
});
