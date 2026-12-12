import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AgentAnswerText } from './AgentAnswerText';
import { parseAnswer } from './agentAnswerBlocks';

describe('AgentAnswerText', () => {
  it('splits an answer into paragraphs, lists and tables', () => {
    const text = [
      '**SOL is more volatile.** Data as of 2026-12-10.',
      '',
      '- **Volatility:** 90.77% vs 79.46%',
      '- Drawdown 57.44%',
      '',
      '| | SOL | ETH |',
      '|---|---|---|',
      '| 30-day | 90.77% | 79.46% |',
      '',
      '1. First',
      '2. Second',
    ].join('\n');

    expect(parseAnswer(text).map(b => b.kind)).toEqual(['text', 'list', 'table', 'list']);
  });

  it('renders bold, list items and table cells as elements', () => {
    render(<AgentAnswerText text={'**Bitcoin** is turbulent.\n\n- Calm: 29.81%\n\n| Coin | Vol |\n|---|---|\n| BTC | 84.42% |'} />);

    expect(screen.getByText('Bitcoin').tagName).toBe('STRONG');
    expect(screen.getByRole('listitem')).toHaveTextContent('Calm: 29.81%');
    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Vol' })).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: '84.42%' })).toBeInTheDocument();
  });

  it('shows markup in an answer as text, never as HTML', () => {
    const { container } = render(<AgentAnswerText text={'<img src=x onerror=alert(1)> and <b>bold</b>'} />);

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  });
});
