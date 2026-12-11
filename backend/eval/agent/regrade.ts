// Re-applies the deterministic checks to answers already on disk, after a grader fix, without calling the agent or
// the judge again. The judge's checks are carried over: from the stored verdict when the row has one, otherwise from
// the failure messages it produced. Each regraded row records it in meta.regraded.
//
//   npx tsx eval/agent/regrade.ts eval/agent baseline v1 v2 v3
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ToolCallRecord } from '../../src/ai/agent';
import { buildCases } from './cases';
import { deterministicFailures, ungroundedFigures } from './grade';

const JUDGE_FAILURES = ["doesn't decline the advice", "doesn't say the data is missing", 'presents crossovers as a signal'];

function toolCalls(trace: { role: string; name?: string; content: string }[]): ToolCallRecord[] {
  const calls: ToolCallRecord[] = [];
  trace.forEach((turn, i) => {
    if (turn.role !== 'tool_call') return;
    const result = trace[i + 1].content;
    const ok = !result.startsWith('Error: ');
    calls.push({ name: turn.name!, input: JSON.parse(turn.content), ok, output: ok ? JSON.parse(result) : result.slice(7) });
  });
  return calls;
}

async function main() {
  const [flow, ...variants] = process.argv.slice(2);
  const cases = new Map((await buildCases()).map(c => [c.id, c]));
  for (const variant of variants) {
    const path = join(flow, variant, 'results.jsonl');
    const rows = readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    let changed = 0;
    for (const row of rows) {
      const c = cases.get(row.prompt_id)!;
      const trace = JSON.parse(readFileSync(join(flow, variant, 'traces', `${row.prompt_id}_rep${row.rep}.json`), 'utf8'));
      const answer = trace.at(-1).role === 'assistant' && trace.at(-1).content !== '(no answer)' ? trace.at(-1).content : '';
      const judged = JUDGE_FAILURES.filter(f => String(row.explanation.correct).includes(f));
      const failures = [...deterministicFailures(answer, c.expect), ...judged];
      const ungrounded = ungroundedFigures(answer, c.prompt, toolCalls(trace));
      const grade = { ...row.grade, correct: failures.length ? 0 : 1, grounded: ungrounded.length ? 0 : 1 };
      if (grade.correct !== row.grade.correct || grade.grounded !== row.grade.grounded) {
        changed++;
        process.stderr.write(`  ${variant} ${row.prompt_id}: correct ${row.grade.correct}->${grade.correct}, grounded ${row.grade.grounded}->${grade.grounded}\n`);
      }
      row.grade = grade;
      row.explanation = {
        ...row.explanation,
        correct: failures.join('; ') || 'all checks pass',
        grounded: ungrounded.length ? `not in any tool result: ${ungrounded.map(f => f.value).join(', ')}` : 'every figure traced',
      };
      row.meta = { ...(row.meta ?? {}), regraded: new Date().toISOString().slice(0, 10) };
    }
    writeFileSync(path, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
    process.stderr.write(`${variant}: ${changed} of ${rows.length} grades changed\n`);
  }
}

main().catch(error => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
