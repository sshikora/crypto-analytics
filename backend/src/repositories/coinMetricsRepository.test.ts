import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getLatestMarketSnapshots,
  getLatestPortfolios,
  getLatestRegimeModel,
  getLatestRiskSummary,
  saveMarketSnapshot,
  savePortfolios,
  saveRiskSummary,
} from './coinMetricsRepository';
import { dynamodb } from '../db/dynamodb';
import type { RiskSummary } from '../services/riskService';
import type { PortfolioSnapshot } from '../services/portfolioService';

vi.mock('../db/dynamodb', () => ({ dynamodb: { send: vi.fn() } }));

const summary = { coinId: 'bitcoin', asOf: '2026-10-25', observations: 366 } as RiskSummary;

describe('coinMetricsRepository', () => {
  beforeEach(() => {
    vi.mocked(dynamodb.send).mockReset();
  });

  it('stores a summary under its coin and price date with the version that computed it', async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({} as never);

    await saveRiskSummary('2026-10-25', summary, 1, '2026-10-25T01:00:00.000Z');

    const input = vi.mocked(dynamodb.send).mock.calls[0][0].input as any;
    expect(input.Item).toEqual({
      coinId: 'bitcoin',
      date: '2026-10-25',
      version: 1,
      computedAt: '2026-10-25T01:00:00.000Z',
      riskSummary: summary,
    });
  });

  it("reads a coin's newest regime model from its own key and parses it", async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({ Items: [{ regimeModel: '{"coinId":"bitcoin","supported":true}' }] } as never);

    await expect(getLatestRegimeModel('bitcoin')).resolves.toEqual({ coinId: 'bitcoin', supported: true });

    const input = vi.mocked(dynamodb.send).mock.calls[0][0].input as any;
    expect(input.ExpressionAttributeValues[':coinId']).toBe('__hmm__bitcoin');
    expect(input.ScanIndexForward).toBe(false);
    expect(input.Limit).toBe(1);
  });

  it('returns null when a coin has no regime model', async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({ Items: [] } as never);
    await expect(getLatestRegimeModel('new-coin')).resolves.toBeNull();
  });

  it('reads the newest row for a coin', async () => {
    const row = { riskSummary: summary, version: 1, computedAt: '2026-10-25T01:00:00.000Z' };
    vi.mocked(dynamodb.send).mockResolvedValue({ Items: [row] } as never);

    await expect(getLatestRiskSummary('bitcoin')).resolves.toEqual(row);

    const input = vi.mocked(dynamodb.send).mock.calls[0][0].input as any;
    expect(input.ExpressionAttributeValues).toEqual({ ':coinId': 'bitcoin' });
    expect(input.ScanIndexForward).toBe(false);
    expect(input.Limit).toBe(1);
  });

  it('stores and reads the market snapshot under a key no coin can have', async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({ Items: [{ rows: [], version: 5, computedAt: 't' }] } as never);

    await saveMarketSnapshot('2026-10-26', [], 5, 't');
    await expect(getLatestMarketSnapshots(2)).resolves.toEqual([{ rows: [], version: 5, computedAt: 't' }]);

    const put = vi.mocked(dynamodb.send).mock.calls[0][0].input as any;
    const query = vi.mocked(dynamodb.send).mock.calls[1][0].input as any;
    expect(put.Item).toEqual({ coinId: '__market__', date: '2026-10-26', version: 5, computedAt: 't', rows: [] });
    expect(query.ExpressionAttributeValues).toEqual({ ':coinId': '__market__' });
    expect(query.ScanIndexForward).toBe(false);
    expect(query.Limit).toBe(2);
  });

  it('reads no market snapshots as an empty list', async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({} as never);
    await expect(getLatestMarketSnapshots(2)).resolves.toEqual([]);
  });

  it('stores the portfolios as JSON under their own key and parses them back', async () => {
    const snapshot = { asOf: '2026-12-06', coins: [], portfolios: [] } as unknown as PortfolioSnapshot;
    vi.mocked(dynamodb.send).mockResolvedValueOnce({} as never);
    vi.mocked(dynamodb.send).mockResolvedValueOnce({
      Items: [{ portfolios: JSON.stringify(snapshot), version: 1, computedAt: 't' }],
    } as never);

    await savePortfolios(snapshot, 1, 't');
    const stored = await getLatestPortfolios();

    const put = vi.mocked(dynamodb.send).mock.calls[0][0].input as any;
    const query = vi.mocked(dynamodb.send).mock.calls[1][0].input as any;
    expect(put.Item).toEqual({ coinId: '__portfolio__', date: '2026-12-06', version: 1, computedAt: 't', portfolios: JSON.stringify(snapshot) });
    expect(query.ExpressionAttributeValues).toEqual({ ':coinId': '__portfolio__' });
    expect(query.ScanIndexForward).toBe(false);
    expect(stored).toEqual({ portfolios: snapshot, version: 1, computedAt: 't' });
  });

  it('returns null for a coin with no rows', async () => {
    vi.mocked(dynamodb.send).mockResolvedValue({ Items: [] } as never);
    await expect(getLatestRiskSummary('newcoin')).resolves.toBeNull();
  });
});
