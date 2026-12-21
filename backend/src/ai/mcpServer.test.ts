import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from './mcpServer';
import { fixtureData } from './fixtureData';
import { agentSnapshot } from '../test/agentSnapshot';

// Building the snapshot runs the real risk fits, which takes a few seconds, so it is built once
const data = fixtureData(agentSnapshot());

async function connect() {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createMcpServer(data).connect(serverTransport);
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(clientTransport);
  return client;
}

describe('MCP server', () => {
  it('lists the eight read-only tools with their input schemas', async () => {
    const { tools } = await (await connect()).listTools();

    expect(tools.map(t => t.name)).toEqual([
      'find_coin',
      'get_price',
      'get_risk_summary',
      'get_market_risk',
      'get_regime',
      'get_scenario',
      'get_signals',
      'get_portfolios',
    ]);
    expect(tools.every(t => t.annotations?.readOnlyHint === true)).toBe(true);
    const market = tools.find(t => t.name === 'get_market_risk')!;
    expect(market.inputSchema.required).toEqual(['sortBy', 'order', 'limit']);
  });

  it('runs a tool and returns its JSON', async () => {
    const result = await (await connect()).callTool({ name: 'find_coin', arguments: { query: 'eth' } });

    expect(result.isError).toBeFalsy();
    const text = (result.content as { type: string; text: string }[])[0].text;
    expect(JSON.parse(text).matches[0].coinId).toBe('ethereum');
  });

  it('reports a failed tool as an error result, not a protocol error', async () => {
    const result = await (await connect()).callTool({ name: 'get_regime', arguments: { coinId: 'solana' } });

    expect(result.isError).toBe(true);
    expect((result.content as { text: string }[])[0].text).toMatch(/No regime model is stored for Solana/);
  });
});
