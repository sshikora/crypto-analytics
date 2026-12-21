import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { askAgent } from './agent';
import { fixtureData } from './fixtureData';
import { agentSnapshot } from '../test/agentSnapshot';

type Block = Record<string, unknown>;

// Drives the SDK's real tool runner against scripted API replies, recording every request it sends
function scriptedClient(replies: { content: Block[]; stop_reason: string }[]) {
  const requests: { body: any; headers: Headers }[] = [];
  let turn = 0;
  const fetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
    const reply = replies[Math.min(turn++, replies.length - 1)];
    const message = {
      id: `msg_${turn}`,
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: reply.content,
      stop_reason: reply.stop_reason,
      stop_sequence: null,
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50, cache_creation_input_tokens: 0 },
    };
    return new Response(JSON.stringify(message), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { client: new Anthropic({ apiKey: 'test', fetch, maxRetries: 0 }), requests };
}

const toolUse = (id: string, name: string, input: Block) => ({ type: 'tool_use', id, name, input });
const data = fixtureData(agentSnapshot());

describe('askAgent', () => {
  it('runs the tools Claude asks for and returns the answer with a trace', async () => {
    const { client, requests } = scriptedClient([
      { content: [toolUse('t1', 'find_coin', { query: 'SOL' })], stop_reason: 'tool_use' },
      { content: [toolUse('t2', 'get_risk_summary', { coinId: 'solana' })], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: 'SOL is more volatile than BTC.' }], stop_reason: 'end_turn' },
    ]);

    const result = await askAgent('How volatile is SOL?', { client, data });

    expect(result.answer).toBe('SOL is more volatile than BTC.');
    expect(result.stopReason).toBe('end_turn');
    expect(result.toolCalls.map(c => [c.name, c.ok])).toEqual([
      ['find_coin', true],
      ['get_risk_summary', true],
    ]);
    expect(result.requests).toBe(3);
    expect(result.usage).toEqual({ inputTokens: 300, outputTokens: 60, cacheReadTokens: 150, cacheWriteTokens: 0 });

    const first = requests[0].body;
    expect(first.model).toBe('claude-opus-5-5');
    expect(first.output_config).toEqual({ effort: 'low' });
    expect(first.fallbacks).toBe('default');
    expect(requests[0].headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(first.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(first.tools.map((t: any) => t.name)).toEqual([
      'find_coin',
      'get_price',
      'get_risk_summary',
      'get_market_risk',
      'get_regime',
      'get_scenario',
      'get_signals',
      'get_portfolios',
    ]);

    // The find_coin result goes back to Claude in the next request
    const results = requests[1].body.messages.at(-1).content;
    expect(results[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(JSON.stringify(results[0].content)).toContain('solana');
  });

  it('returns a failed tool call to Claude as an error and records it', async () => {
    const { client, requests } = scriptedClient([
      { content: [toolUse('t1', 'get_risk_summary', { coinId: 'notacoin' })], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: "That coin isn't covered." }], stop_reason: 'end_turn' },
    ]);

    const result = await askAgent('Risk of notacoin?', { client, data });

    expect(result.toolCalls).toEqual([
      { name: 'get_risk_summary', input: { coinId: 'notacoin' }, ok: false, output: expect.stringMatching(/Unknown coinId/) },
    ]);
    const toolResult = requests[1].body.messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(true);
    expect(JSON.stringify(toolResult.content)).toContain('find_coin');
  });

  it('stops at the iteration cap when Claude keeps calling tools', async () => {
    const { client, requests } = scriptedClient([
      { content: [toolUse('t', 'find_coin', { query: 'BTC' })], stop_reason: 'tool_use' },
    ]);

    const result = await askAgent('Loop forever', { client, data, maxIterations: 3 });

    expect(requests).toHaveLength(3);
    expect(result.stopReason).toBe('tool_use');
    expect(result.answer).toBe('');
  });
});
