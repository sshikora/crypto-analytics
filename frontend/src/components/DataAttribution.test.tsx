import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DataAttribution } from './DataAttribution';

describe('DataAttribution', () => {
  it('credits CoinGecko with a link to its site', () => {
    render(<DataAttribution />);

    expect(screen.getByText(/Market data powered by/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CoinGecko' })).toHaveAttribute('href', 'https://www.coingecko.com');
  });
});
