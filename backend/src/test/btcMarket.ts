import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { marketEvents } from '../services/marketEvents';
import { marketRiskRow, MarketRisk, summarizeRisk } from '../services/riskService';
import type { StoredPrice } from '../repositories/priceHistoryRepository';

const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'returns', 'btc_daily.json'), 'utf8')) as {
  timestamps: number[];
  prices: number[];
};
const prices: StoredPrice[] = fixture.prices.map((price, i) => ({
  date: new Date(fixture.timestamps[i]).toISOString().slice(0, 10),
  timestamp: fixture.timestamps[i],
  price,
}));

// The nightly market comparison as it would have run on BTC's real prices, with the run after closeDate
export function btcMarket(closeDate: string): MarketRisk {
  const end = prices.findIndex(p => p.date === closeDate) + 1;
  const row = (n: number) => marketRiskRow(prices[n - 1].date, summarizeRisk('bitcoin', prices.slice(0, n)));
  const [latest, previous] = [row(end), row(end - 1)];
  return {
    computedAt: `${nextDay(closeDate)}T01:00:40Z`,
    rows: [latest],
    previousComputedAt: `${closeDate}T01:00:40Z`,
    events: marketEvents([latest], [previous]),
  };
}

function nextDay(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}
