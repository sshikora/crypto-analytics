import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentAnswer } from '../ai/agent';
import { UsageStore } from '../ai/usage';
import { AgentDeps, createAgentResolvers, MAX_QUESTION_LENGTH } from './agentResolvers';

const signedIn = { user: { sub: 'user-1' } };
const signedOut = { user: null };

const answer = (overrides: Partial<AgentAnswer> = {}): AgentAnswer => ({
  answer: 'SOL is more volatile than ETH.',
  toolCalls: [{ name: 'find_coin', input: { query: 'SOL' }, ok: true, output: {} }],
  stopReason: 'end_turn',
  requests: 2,
  usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 50, cacheWriteTokens: 0 },
  model: 'claude-opus-5-5',
  ...overrides,
});

// A usage store in memory, enforcing the limit the way the DynamoDB one does
function memoryUsage(start = 0): UsageStore & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  const key = (u: string, d: string) => `${u}/${d}`;
  return {
    counts,
    used: async (u, d) => counts.get(key(u, d)) ?? start,
    take: async (u, d, limit) => {
      const n = counts.get(key(u, d)) ?? start;
      if (n >= limit) return false;
      counts.set(key(u, d), n + 1);
      return true;
    },
  };
}

let deps: AgentDeps;
const resolvers = () => createAgentResolvers(deps);
const ask = (question: string, context: any = signedIn) =>
  resolvers().Mutation.askAgent(undefined, { question }, context);

describe('agentResolvers', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    deps = {
      available: () => true,
      ask: vi.fn(async () => answer()),
      usage: memoryUsage(),
      now: () => new Date('2026-12-12T09:00:00Z'),
    };
  });

  it('answers a signed-in question and reports what the agent looked up', async () => {
    const result = await ask('  Is SOL riskier than ETH?  ');

    expect(deps.ask).toHaveBeenCalledWith('Is SOL riskier than ETH?');
    expect(result).toEqual({
      answer: 'SOL is more volatile than ETH.',
      complete: true,
      toolCalls: [{ name: 'find_coin', input: '{"query":"SOL"}', ok: true }],
      remaining: 19,
    });
  });

  it('logs tokens and cost but neither the question nor the user', async () => {
    await ask('Is SOL riskier than ETH?');

    const line = JSON.parse(vi.mocked(console.log).mock.calls[0][0] as string);
    expect(line).toMatchObject({ event: 'agent_answer', model: 'claude-opus-5-5', questionChars: 24, tools: ['find_coin'] });
    expect(line.costUsd).toBeCloseTo((100 * 4 + 20 * 20 + 50 * 0.4) / 1e6, 10);
    expect(JSON.stringify(line)).not.toContain('SOL');
    expect(JSON.stringify(line)).not.toContain('user-1');
  });

  it('requires sign-in', async () => {
    await expect(ask('Is SOL risky?', signedOut)).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
    await expect(resolvers().Query.agentQuota(undefined, undefined, signedOut)).rejects.toMatchObject({
      extensions: { code: 'UNAUTHENTICATED' },
    });
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('says the agent is unavailable before the key is configured, without counting the question', async () => {
    deps.available = () => false;

    await expect(ask('Is SOL risky?')).rejects.toMatchObject({ extensions: { code: 'UNAVAILABLE' } });
    expect(await resolvers().Query.agentQuota(undefined, undefined, signedIn)).toEqual({ available: false, limit: 20, remaining: 20 });
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('rejects empty and overlong questions without counting them', async () => {
    await expect(ask('   ')).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    await expect(ask('x'.repeat(MAX_QUESTION_LENGTH + 1))).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(await resolvers().Query.agentQuota(undefined, undefined, signedIn)).toMatchObject({ remaining: 20 });
  });

  it('stops at 20 questions a day, per user, and resets the next UTC day', async () => {
    deps.usage = memoryUsage(19);

    await ask('one more');
    await expect(ask('and another')).rejects.toMatchObject({ extensions: { code: 'DAILY_LIMIT' } });
    expect(deps.ask).toHaveBeenCalledTimes(1);

    deps.now = () => new Date('2026-12-13T00:00:01Z');
    deps.usage = memoryUsage();
    await expect(ask('a new day')).resolves.toMatchObject({ remaining: 19 });
  });

  it('turns an unfinished or refused run into a plain message', async () => {
    deps.ask = vi.fn(async () => answer({ answer: '', stopReason: 'tool_use' }));
    expect(await ask('Compare every coin')).toMatchObject({ complete: false, answer: expect.stringMatching(/couldn't finish/) });

    deps.ask = vi.fn(async () => answer({ answer: '', stopReason: 'refusal' }));
    expect(await ask('Something else')).toMatchObject({ complete: false, answer: expect.stringMatching(/can't help/) });
  });

  it('gives up with a message when an answer takes too long', async () => {
    vi.useFakeTimers();
    deps.ask = vi.fn(() => new Promise<AgentAnswer>(() => {}));

    const pending = ask('A slow question');
    const check = expect(pending).rejects.toMatchObject({ extensions: { code: 'TIMEOUT' } });
    await vi.advanceTimersByTimeAsync(50_001);
    await check;
    vi.useRealTimers();
  });
});
