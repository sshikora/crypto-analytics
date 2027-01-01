import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSchema, createYoga } from 'graphql-yoga';
import { typeDefs } from '../schema/graphql';
import { holdingsResolvers } from './holdingsResolvers';
import { getHoldings, putHoldings, deleteHoldings } from '../db/holdingsDynamodb';
import { getMarketRisk } from '../services/riskService';

vi.mock('../db/holdingsDynamodb');
vi.mock('../services/riskService', () => ({ getMarketRisk: vi.fn() }));

// Only the holdings fields are exercised; the rest of the schema needs its own resolvers. Masking is off because
// tests load two copies of graphql, so yoga would mask the resolvers' GraphQLErrors; production loads one.
let currentUser: { sub: string } | null = null;
const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers: holdingsResolvers }),
  context: () => ({ user: currentUser }),
  maskedErrors: false,
  logging: false,
});

type Result = { data?: any; errors?: { message: string; extensions: { code?: string } }[] };

async function run(query: string, user: { sub: string } | null, variables?: Record<string, unknown>): Promise<Result> {
  currentUser = user;
  const response = await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}

const SAVE = 'mutation ($h: [HoldingInput!]!) { saveHoldings(holdings: $h) { holdings { coinId quantity } updatedAt } }';

describe('holdings API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMarketRisk).mockResolvedValue({ rows: [{ coinId: 'bitcoin' }, { coinId: 'ethereum' }] } as never);
  });

  it('requires sign-in for every operation', async () => {
    for (const source of ['{ myHoldings { holdings { coinId } } }', 'mutation { deleteHoldings }']) {
      const result = await run(source, null);
      expect(result.errors?.[0].message).toBe('Sign in to keep a portfolio.');
      expect(result.errors?.[0].extensions.code).toBe('UNAUTHENTICATED');
    }
    const result = await run(SAVE, null, { h: [{ coinId: 'bitcoin', quantity: 1 }] });
    expect(result.errors?.[0].extensions.code).toBe('UNAUTHENTICATED');
    expect(putHoldings).not.toHaveBeenCalled();
    expect(deleteHoldings).not.toHaveBeenCalled();
  });

  it("reads and writes only the signed-in user's holdings", async () => {
    vi.mocked(getHoldings).mockResolvedValue(null);

    const read = await run('{ myHoldings { holdings { coinId quantity } updatedAt } }', { sub: 'user-1' });
    expect(read.data).toEqual({ myHoldings: { holdings: [], updatedAt: null } });
    expect(getHoldings).toHaveBeenCalledWith('user-1');

    const saved = await run(SAVE, { sub: 'user-1' }, { h: [{ coinId: 'ethereum', quantity: 12 }] });
    expect(saved.errors).toBeUndefined();
    expect(vi.mocked(putHoldings).mock.calls[0][0]).toBe('user-1');

    await run('mutation { deleteHoldings }', { sub: 'user-1' });
    expect(deleteHoldings).toHaveBeenCalledWith('user-1');
  });

  it('returns validation problems as user input errors with their message', async () => {
    const result = await run(SAVE, { sub: 'user-1' }, { h: [{ coinId: 'ethereum', quantity: -3 }] });

    expect(result.errors?.[0].message).toBe('The quantity for ethereum must be a positive number');
    expect(result.errors?.[0].extensions.code).toBe('BAD_USER_INPUT');
  });

  it('never logs holdings', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map(level => vi.spyOn(console, level));
    vi.mocked(putHoldings).mockRejectedValueOnce(new Error('throttled'));

    const failed = await run(SAVE, { sub: 'user-1' }, { h: [{ coinId: 'ethereum', quantity: 12.5 }] });
    await run(SAVE, { sub: 'user-1' }, { h: [{ coinId: 'ethereum', quantity: 12.5 }] });
    expect(failed.errors?.[0].message).toBe('throttled');

    for (const spy of spies) {
      expect(spy.mock.calls.flat().join(' ')).not.toContain('12.5');
      spy.mockRestore();
    }
  });
});
