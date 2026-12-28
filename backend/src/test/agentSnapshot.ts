import { AgentSnapshot } from '../ai/fixtureData';
import { marketRiskRow, summarizeRisk } from '../services/riskService';
import { StoredPrice } from '../repositories/priceHistoryRepository';

const DAY = 86_400_000;

// A year of daily closes from a seeded random walk, so the risk summary is computed by the real code
function prices(seed: number, dailyVolatility: number, days = 400): StoredPrice[] {
  let state = seed;
  const uniform = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return (state + 0.5) / 2_147_483_648;
  };
  const start = Date.UTC(2025, 10, 1);
  let price = 100;
  return Array.from({ length: days }, (_, i) => {
    const z = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
    price *= Math.exp(dailyVolatility * z);
    const timestamp = start + i * DAY;
    return { date: new Date(timestamp).toISOString().slice(0, 10), timestamp, price };
  });
}

export function agentSnapshot(): AgentSnapshot {
  const btc = prices(1, 0.025);
  const sol = prices(2, 0.05);
  const eth = prices(3, 0.035);
  const riskSummaries = {
    bitcoin: summarizeRisk('bitcoin', btc),
    solana: summarizeRisk('solana', sol, btc),
    ethereum: summarizeRisk('ethereum', eth, btc),
  };
  const asOf = btc[btc.length - 1].date;
  const last = btc[btc.length - 1].price;
  const bitcoinPrice = {
    quotedAt: `${asOf}T14:05:00.000Z`,
    priceUsd: last * 1.01,
    change24hPct: 1.234,
    high24hUsd: last * 1.02,
    low24hUsd: last * 0.99,
    marketCapUsd: last * 19_900_000,
    volume24hUsd: last * 400_000,
    allTimeHighUsd: last * 1.5,
    allTimeHighDate: '2025-10-06',
    closes: btc.slice(-367).map(p => ({ date: p.date, priceUsd: p.price })),
  };

  return {
    coins: [
      { coinId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', rank: 1 },
      { coinId: 'ethereum', symbol: 'ETH', name: 'Ethereum', rank: 2 },
      { coinId: 'solana', symbol: 'SOL', name: 'Solana', rank: 6 },
      { coinId: 'bitcoin-cash', symbol: 'BCH', name: 'Bitcoin Cash', rank: 15 },
    ],
    prices: { bitcoin: bitcoinPrice },
    riskSummaries,
    marketRisk: {
      computedAt: `${asOf}T01:04:00Z`,
      rows: Object.values(riskSummaries).map(s => marketRiskRow(asOf, s)),
      previousComputedAt: null,
      events: [],
    },
    regimeModels: {
      bitcoin: {
        coinId: 'bitcoin',
        asOf,
        observations: 365,
        logLikelihood: 800,
        aic: -1580,
        bic: -1550,
        oneStateBic: -1500,
        supported: true,
        states: [
          { name: 'calm', dailyMean: 0.001, annualizedVolatility: 0.352, stayProbability: 0.97, expectedDays: 33.3, longRunShare: 0.7 },
          { name: 'turbulent', dailyMean: -0.002, annualizedVolatility: 0.718, stayProbability: 0.93, expectedDays: 14.3, longRunShare: 0.3 },
        ],
        turbulentProbability: 0.81,
        nextDayTurbulentProbability: 0.77,
        history: { dates: [], filtered: [], smoothed: [] },
      },
    },
    scenarios: {
      bitcoin: {
        coinId: 'bitcoin',
        asOf,
        startPrice: 100,
        observations: 365,
        paths: 10_000,
        quantiles: [0.05, 0.25, 0.5, 0.75, 0.95],
        models: [
          {
            model: 'garchBootstrap',
            startingVolatility: 0.42,
            fan: [],
            horizons: [
              {
                days: 10,
                mean: 0.004,
                standardError: 0.001,
                tailRisk: [{ confidence: 0.95, valueAtRisk: 0.121, expectedShortfall: 0.163 }],
                drawdownProbabilities: [{ threshold: 0.2, probability: 0.087 }],
                distribution: [],
              },
            ],
          },
        ],
      },
    },
    signals: {},
    portfolios: {
      asOf,
      windowStart: '2026-09-10',
      observations: 90,
      maxWeight: 0.2,
      shrinkage: 0.476,
      averageCorrelation: 0.55,
      coins: [
        { coinId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', marketCap: 1e12, annualizedVolatility: 0.52, windowReturn: -0.3 },
        { coinId: 'solana', symbol: 'SOL', name: 'Solana', marketCap: 1e11, annualizedVolatility: 0.9, windowReturn: -0.4 },
      ],
      portfolios: [
        {
          strategy: 'minVarianceCapped',
          holdings: [
            { coinId: 'solana', weight: 0.2, riskShare: 0.31 },
            { coinId: 'bitcoin', weight: 0.8, riskShare: 0.69 },
          ],
          forecastVolatility: 0.361,
          windowReturn: -0.275,
          effectiveHoldings: 1.5,
        },
        {
          strategy: 'capWeight',
          holdings: [{ coinId: 'bitcoin', weight: 1, riskShare: 1 }],
          forecastVolatility: 0.52,
          windowReturn: -0.39,
          effectiveHoldings: 1,
        },
      ],
    },
  };
}
