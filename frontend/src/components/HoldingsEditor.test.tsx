import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { HoldingsEditor } from './HoldingsEditor';
import { COVERED_COINS } from '../test/coveredCoins';
import type { Holding } from '../types/holdings';

const onSave = vi.fn();
const onDelete = vi.fn();

function renderEditor(saved: Holding[] = [], props: Partial<React.ComponentProps<typeof HoldingsEditor>> = {}) {
  return render(
    <HoldingsEditor coins={COVERED_COINS} saved={saved} saving={false} onSave={onSave} onDelete={onDelete} {...props} />
  );
}

const save = () => screen.getByRole('button', { name: 'Save' });

describe('HoldingsEditor', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adds coins, values them at today’s price and saves the quantities', () => {
    renderEditor();
    expect(save()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Add a coin'), { target: { value: 'bitcoin' } });
    fireEvent.change(screen.getByLabelText('Add a coin'), { target: { value: 'solana' } });
    expect(save()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Quantity of Bitcoin (BTC)'), { target: { value: '0.5' } });
    fireEvent.change(screen.getByLabelText('Quantity of Solana (SOL)'), { target: { value: '120' } });

    expect(screen.getByText('$41,472')).toBeInTheDocument();
    expect(screen.getByText('$12,767')).toBeInTheDocument();
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledWith([
      { coinId: 'bitcoin', quantity: 0.5 },
      { coinId: 'solana', quantity: 120 },
    ]);
  });

  it('offers each coin once', () => {
    renderEditor([{ coinId: 'bitcoin', quantity: 0.5 }]);
    const options = within(screen.getByLabelText('Add a coin')).getAllByRole('option').map(o => o.textContent);

    expect(options).not.toContain('BTC — Bitcoin');
    expect(options).toContain('ETH — Ethereum');
  });

  it('flags a quantity that is not a positive number and will not save it', () => {
    renderEditor([{ coinId: 'ethereum', quantity: 8 }]);
    const input = screen.getByLabelText('Quantity of Ethereum (ETH)');

    expect(input).toHaveValue('8');
    fireEvent.change(input, { target: { value: '-3' } });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Each quantity must be a positive number.');
    expect(save()).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Undo changes' }));
    expect(input).toHaveValue('8');
  });

  it('removes a coin', () => {
    renderEditor([
      { coinId: 'ethereum', quantity: 8 },
      { coinId: 'tether', quantity: 5000 },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Tether (USDT)' }));
    fireEvent.click(save());

    expect(onSave).toHaveBeenCalledWith([{ coinId: 'ethereum', quantity: 8 }]);
  });

  it('previews a CSV and replaces or adds to the list with it', () => {
    renderEditor([{ coinId: 'bitcoin', quantity: 0.25 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Import from CSV' }));
    fireEvent.change(screen.getByLabelText('CSV to import'), { target: { value: 'symbol,quantity\nBTC,0.25\nPEPE,100\nETH,8' } });

    expect(screen.getByText('Bitcoin (BTC): 0.25')).toBeInTheDocument();
    expect(screen.getByText("PEPE isn't one of the coins the risk models cover")).toBeInTheDocument();
    expect(screen.getByText(/2 coins read; 1 line skipped/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add these to my list' }));
    expect(screen.getByLabelText('Quantity of Bitcoin (BTC)')).toHaveValue('0.5');
    fireEvent.click(save());
    expect(onSave).toHaveBeenLastCalledWith([
      { coinId: 'bitcoin', quantity: 0.5 },
      { coinId: 'ethereum', quantity: 8 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Import from CSV' }));
    fireEvent.change(screen.getByLabelText('CSV to import'), { target: { value: 'SOL,120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Replace my list with these' }));
    fireEvent.click(save());
    expect(onSave).toHaveBeenLastCalledWith([{ coinId: 'solana', quantity: 120 }]);
  });

  it('asks before deleting the saved holdings', () => {
    renderEditor([{ coinId: 'bitcoin', quantity: 0.5 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete my holdings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete my holdings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('shows what the server refused', () => {
    renderEditor([{ coinId: 'bitcoin', quantity: 0.5 }], { error: 'A portfolio can hold up to 30 coins' });

    expect(screen.getByRole('alert')).toHaveTextContent('A portfolio can hold up to 30 coins');
  });
});
