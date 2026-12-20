// Splits the small part of Markdown the agent writes into blocks: paragraphs, bullet and numbered lists, and pipe
// tables. AgentAnswerText renders them.

export type Block =
  | { kind: 'text'; lines: string[] }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; rows: string[][] };

const LIST_ITEM = /^\s*(?:[-*•]|(\d+)\.)\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|[\s:|-]+\|\s*$/;

function cells(line: string): string[] {
  return line.trim().slice(1, -1).split('|').map(c => c.trim());
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^#{1,6}\s+/, '');
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ kind: 'text', lines: [] });
      continue;
    }
    const item = line.match(LIST_ITEM);
    if (TABLE_ROW.test(line)) {
      if (TABLE_RULE.test(line)) continue;
      if (last?.kind === 'table') last.rows.push(cells(line));
      else blocks.push({ kind: 'table', rows: [cells(line)] });
    } else if (item) {
      const ordered = item[1] !== undefined;
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item[2]);
      else blocks.push({ kind: 'list', ordered, items: [item[2]] });
    } else if (last?.kind === 'text') {
      last.lines.push(line.trim());
    } else {
      blocks.push({ kind: 'text', lines: [line.trim()] });
    }
  }
  return blocks.filter(b => b.kind !== 'text' || b.lines.length > 0);
}
