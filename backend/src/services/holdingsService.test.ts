import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteUserHoldings, getUserHoldings, MAX_HOLDINGS, saveUserHoldings } from './holdingsService';
import { deleteHoldings, getHoldings, putHoldings } from '../db/holdingsDynamodb';
import { getMarketRisk } from './riskService';

vi.mock('../db/holdingsDynamodb');
vi.mock('./riskService', () => ({ getMarketRisk: vi.fn() }));

const NOW = new Date('2027-01-01T18:00:00Z');
// Stand-in for the nightly snapshot's 100 coins
const COVERED = ['bitcoin', 'ethereum', 'solana', 'tether', ...Array.from({ length: 40 }, (_, i) => `coin-${i}`)];

describe('holdings service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMarketRisk).mockResolvedValue({
      computedAt: '2027-01-01T01:00:52Z',
      rows: COVERED.map(coinId => ({ coinId })),
      previousComputedAt: null,
      events: [],
    } as never);
  });

  it('returns an empty portfolio for a user who has not saved one', async () => {
    vi.mocked(getHoldings).mockResolvedValue(null);

    await expect(getUserHoldings('user-1')).resolves.toEqual({ holdings: [], updatedAt: null });
  });

  it('returns the saved holdings', async () => {
    const stored = { userId: 'user-1', holdings: [{ coinId: 'bitcoin', quantity: 0.35 }], updatedAt: '2027-01-01T17:00:00Z' };
    vi.mocked(getHoldings).mockResolvedValue(stored);

    await expect(getUserHoldings('user-1')).resolves.toEqual({ holdings: stored.holdings, updatedAt: stored.updatedAt });
    expect(getHoldings).toHaveBeenCalledWith('user-1');
  });

  it('saves the whole list for the user, keeping only coin and quantity', async () => {
    const holdings = [
      { coinId: 'bitcoin', quantity: 0.35 },
      { coinId: 'tether', quantity: 2500, note: 'dropped' },
    ];

    const saved = await saveUserHoldings('user-1', holdings as never, NOW);

    const clean = [{ coinId: 'bitcoin', quantity: 0.35 }, { coinId: 'tether', quantity: 2500 }];
    expect(putHoldings).toHaveBeenCalledWith('user-1', clean, '2027-01-01T18:00:00.000Z');
    expect(saved).toEqual({ holdings: clean, updatedAt: '2027-01-01T18:00:00.000Z' });
  });

  it('deletes the holdings when the list is empty', async () => {
    await expect(saveUserHoldings('user-1', [], NOW)).resolves.toEqual({ holdings: [], updatedAt: null });
    expect(deleteHoldings).toHaveBeenCalledWith('user-1');
    expect(putHoldings).not.toHaveBeenCalled();
  });

  it(`allows up to ${MAX_HOLDINGS} coins, each once`, async () => {
    const many = COVERED.slice(0, MAX_HOLDINGS + 1).map(coinId => ({ coinId, quantity: 1 }));

    await expect(saveUserHoldings('user-1', many.slice(0, MAX_HOLDINGS), NOW)).resolves.toBeTruthy();
    await expect(saveUserHoldings('user-1', many, NOW)).rejects.toThrow(`A portfolio can hold up to ${MAX_HOLDINGS} coins`);
    await expect(
      saveUserHoldings('user-1', [{ coinId: 'bitcoin', quantity: 1 }, { coinId: 'bitcoin', quantity: 2 }], NOW)
    ).rejects.toThrow('Each coin can appear only once');
  });

  it('requires a positive, finite, plausible quantity', async () => {
    for (const quantity of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2e12]) {
      await expect(saveUserHoldings('user-1', [{ coinId: 'ethereum', quantity }], NOW)).rejects.toThrow(
        'The quantity for ethereum must be a positive number'
      );
    }
    expect(putHoldings).not.toHaveBeenCalled();
  });

  it('names the coins outside the nightly models', async () => {
    await expect(
      saveUserHoldings('user-1', [{ coinId: 'bitcoin', quantity: 1 }, { coinId: 'some-small-coin', quantity: 5 }], NOW)
    ).rejects.toThrow('Only the coins in the nightly risk models can be added. Not covered: some-small-coin');
    expect(putHoldings).not.toHaveBeenCalled();
  });

  it('deletes on request', async () => {
    await deleteUserHoldings('user-1');
    expect(deleteHoldings).toHaveBeenCalledWith('user-1');
  });
});
