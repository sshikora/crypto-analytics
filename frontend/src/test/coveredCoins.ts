import type { CoveredCoin } from '../types/holdings';

// Names and symbols from CoinGecko, with each coin's last close in fixtures/holdingsRisk.json
export const COVERED_COINS: CoveredCoin[] = [
  { coinId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', price: 82943.83 },
  { coinId: 'ethereum', symbol: 'ETH', name: 'Ethereum', price: 2446.49 },
  { coinId: 'tether', symbol: 'USDT', name: 'Tether', price: 0.9993 },
  { coinId: 'solana', symbol: 'SOL', name: 'Solana', price: 106.39 },
  {
    coinId: 'blackrock-usd-institutional-digital-liquidity-fund',
    symbol: 'BUIDL',
    name: 'BlackRock USD Institutional Digital Liquidity Fund',
    price: 1,
  },
];
