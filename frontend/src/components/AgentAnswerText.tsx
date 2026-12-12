import React from 'react';
import { parseAnswer } from './agentAnswerBlocks';

// Renders the agent's answer, with **bold** inside paragraphs, list items and table cells. It builds React elements
// rather than HTML, so nothing in an answer can inject markup.

function inline(text: string): React.ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part
    );
}

export const AgentAnswerText: React.FC<{ text: string }> = ({ text }) => (
  <div className="space-y-3 text-gray-800">
    {parseAnswer(text).map((block, i) => {
      if (block.kind === 'list') {
        const items = block.items.map((item, j) => <li key={j}>{inline(item)}</li>);
        return block.ordered ? (
          <ol key={i} className="list-decimal pl-5 space-y-1">{items}</ol>
        ) : (
          <ul key={i} className="list-disc pl-5 space-y-1">{items}</ul>
        );
      }
      if (block.kind === 'table') {
        const [head, ...body] = block.rows;
        return (
          <div key={i} className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr className="border-b text-left">
                  {head.map((c, j) => (
                    <th key={j} className="py-1 pr-4 font-medium">{inline(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((row, r) => (
                  <tr key={r} className="border-b border-gray-100">
                    {row.map((c, j) => (
                      <td key={j} className="py-1 pr-4 tabular-nums">{inline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      return <p key={i}>{inline(block.lines.join(' '))}</p>;
    })}
  </div>
);
