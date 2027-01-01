import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { deleteHoldings, getHoldings, putHoldings } from './holdingsDynamodb';

const send = vi.spyOn(DynamoDBDocumentClient.prototype, 'send');

describe('holdings table', () => {
  beforeEach(() => {
    send.mockReset();
    delete process.env.DYNAMODB_HOLDINGS_TABLE;
  });

  it('keeps one item per user in the production table unless another is configured', async () => {
    send.mockResolvedValue({} as never);

    await putHoldings('user-1', [{ coinId: 'bitcoin', quantity: 0.35 }], '2027-01-01T18:00:00.000Z');
    expect((send.mock.calls[0][0] as any).input).toEqual({
      TableName: 'crypto-analytics-production-portfolio-holdings',
      Item: { userId: 'user-1', holdings: [{ coinId: 'bitcoin', quantity: 0.35 }], updatedAt: '2027-01-01T18:00:00.000Z' },
    });

    process.env.DYNAMODB_HOLDINGS_TABLE = 'holdings-test';
    await deleteHoldings('user-1');
    expect((send.mock.calls[1][0] as any).input).toEqual({ TableName: 'holdings-test', Key: { userId: 'user-1' } });
  });

  it('reads the user item, or null when there is none', async () => {
    send.mockResolvedValueOnce({ Item: { userId: 'user-1', holdings: [], updatedAt: 'x' } } as never);
    send.mockResolvedValueOnce({} as never);

    await expect(getHoldings('user-1')).resolves.toEqual({ userId: 'user-1', holdings: [], updatedAt: 'x' });
    await expect(getHoldings('user-2')).resolves.toBeNull();
    expect((send.mock.calls[1][0] as any).input.Key).toEqual({ userId: 'user-2' });
  });
});
