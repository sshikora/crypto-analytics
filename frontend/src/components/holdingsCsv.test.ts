import { describe, expect, it } from 'vitest';
import { findCoin, parseHoldingsCsv, parseQuantity } from './holdingsCsv';
import { COVERED_COINS } from '../test/coveredCoins';

describe('parseQuantity', () => {
  it.each([
    ['0.5', 0.5],
    ['12', 12],
    ['.25', 0.25],
    ['1e3', 1000],
    ['50 000', 50000],
    ['1,234.5', 1234.5],
    ['1,234,567', 1234567],
    ['0,25', 0.25],
    ['12,5', 12.5],
  ])('reads %s as %d', (text, value) => expect(parseQuantity(text)).toBe(value));

  it.each(['', '0', '-1', 'abc', '1,500', '1.234,5', '$100', 'Infinity'])('refuses %s', text =>
    expect(parseQuantity(text)).toBeNull()
  );
});

describe('findCoin', () => {
  it('matches a CoinGecko id, then a symbol, then a name, ignoring case', () => {
    expect(findCoin('ethereum', COVERED_COINS).map(c => c.symbol)).toEqual(['ETH']);
    expect(findCoin(' usdt ', COVERED_COINS).map(c => c.coinId)).toEqual(['tether']);
    expect(findCoin('BlackRock USD Institutional Digital Liquidity Fund', COVERED_COINS)).toHaveLength(1);
    expect(findCoin('PEPE', COVERED_COINS)).toEqual([]);
  });
});

describe('parseHoldingsCsv', () => {
  it('skips a header, reads each line and adds up lines for the same coin', () => {
    const result = parseHoldingsCsv('Symbol,Quantity\nBTC,0.25\n\nETH,8\nbtc,0.25\n', COVERED_COINS);

    expect(result.lines.map(l => l.line)).toEqual([2, 4, 5]);
    expect(result.lines.every(l => !l.error)).toBe(true);
    expect(result.holdings).toEqual([
      { coinId: 'bitcoin', quantity: 0.5 },
      { coinId: 'ethereum', quantity: 8 },
    ]);
  });

  it('accepts semicolons, tabs and quoted thousands', () => {
    expect(parseHoldingsCsv('SOL;120,5', COVERED_COINS).holdings).toEqual([{ coinId: 'solana', quantity: 120.5 }]);
    expect(parseHoldingsCsv('USDT\t5000', COVERED_COINS).holdings).toEqual([{ coinId: 'tether', quantity: 5000 }]);
    expect(parseHoldingsCsv('USDT,"5,000,000"', COVERED_COINS).holdings).toEqual([{ coinId: 'tether', quantity: 5000000 }]);
  });

  it('explains each line it skips and keeps the rest', () => {
    const result = parseHoldingsCsv(
      'BTC,0.5\nPEPE,1000000\nETH,-2\nSOL,1,500\nUSDT,"1,500"\nBUIDL,2000,extra\n,4',
      COVERED_COINS
    );

    expect(result.lines.map(l => l.error)).toEqual([
      undefined,
      "PEPE isn't one of the coins the risk models cover",
      '"-2" isn\'t a positive quantity',
      'Expected two columns: symbol and quantity',
      '"1,500" could mean 1500 or 1.5; write it without the comma',
      'Expected two columns: symbol and quantity',
      'No coin',
    ]);
    expect(result.holdings).toEqual([{ coinId: 'bitcoin', quantity: 0.5 }]);
  });

  it('asks for the id when a symbol matches two coins', () => {
    const coins = [...COVERED_COINS, { coinId: 'another-btc', symbol: 'BTC', name: 'Another BTC', price: 1 }];
    const [line] = parseHoldingsCsv('BTC,1', coins).lines;

    expect(line.error).toBe("BTC matches Bitcoin and Another BTC; use the coin's id");
    expect(parseHoldingsCsv('bitcoin,1', coins).holdings).toEqual([{ coinId: 'bitcoin', quantity: 1 }]);
  });
});
