import * as dotenv from 'dotenv';
dotenv.config({ quiet: true });

import Anthropic from '@anthropic-ai/sdk';
import { askAgent } from './agent';
import { liveData } from './agentData';

// Claude Opus 5.5 list prices per million tokens; cache reads are a tenth of input, 5-minute cache writes 1.25x
const PRICE = { input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 };

async function main() {
  const question = process.argv.slice(2).join(' ').trim();
  if (!question) {
    console.error('Usage: npm run ask -- "Is SOL riskier than ETH right now?"');
    process.exit(2);
  }

  // A key of the project's own, so a general ANTHROPIC_API_KEY in the shell is never billed by mistake
  const apiKey = process.env.CQL_ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('Set CQL_ANTHROPIC_API_KEY in backend/.env to the CryptoQuantLab workspace key.');
    process.exit(2);
  }

  // The services log their API calls; keep stdout for the answer
  const log = console.log;
  console.log = () => {};
  const result = await askAgent(question, { client: new Anthropic({ apiKey }), data: liveData });
  console.log = log;

  const { usage } = result;
  const cost =
    (usage.inputTokens * PRICE.input +
      usage.outputTokens * PRICE.output +
      usage.cacheReadTokens * PRICE.cacheRead +
      usage.cacheWriteTokens * PRICE.cacheWrite) /
    1e6;

  console.log(result.answer || '(no answer)');
  console.log('\nLooked up:');
  for (const call of result.toolCalls) {
    console.log(`  ${call.ok ? '✓' : '✗'} ${call.name} ${JSON.stringify(call.input)}`);
  }
  console.log(
    `\n${result.model}, stop: ${result.stopReason}, ${result.requests} requests, ` +
      `${usage.inputTokens} in / ${usage.outputTokens} out / ${usage.cacheReadTokens} cached, about $${cost.toFixed(4)}`
  );
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
