import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPortfolios,
  computePortfolios,
  getPortfolios,
  MAX_WEIGHT,
  Portfolio,
  PortfolioCandidate,
  PortfolioSnapshot,
  PORTFOLIO_VERSION,
  WINDOW_DAYS,
} from './portfolioService';
import { constantCorrelationShrinkage } from '../models/covariance';
import { efficientFrontier, portfolioVariance } from '../models/portfolio';
import { getDailyPrices, StoredPrice } from '../repositories/priceHistoryRepository';
import { getLatestPortfolios } from '../repositories/coinMetricsRepository';

vi.mock('../repositories/priceHistoryRepository', () => ({ getDailyPrices: vi.fn() }));
vi.mock('../repositories/coinMetricsRepository', () => ({ getLatestPortfolios: vi.fn() }));

const END = '2026-12-06';
const DAY = 86_400_000;

// Deterministic normal draws (Box-Muller on a linear congruential generator)
function generator(seed: number) {
  let state = seed;
  const uniform = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return (state + 0.5) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const market = generator(7);
const marketReturns = Array.from({ length: WINDOW_DAYS + 5 }, () => 0.02 * market());

// Closes ending on `end`, driven by one shared market factor plus the coin's own noise
function prices(seed: number, dailyVolatility: number, end = END, days = WINDOW_DAYS + 5): StoredPrice[] {
  const own = generator(seed);
  let price = 100;
  const endTime = Date.parse(`${end}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const timestamp = endTime - (days - 1 - i) * DAY;
    if (i > 0) price *= 1 + (dailyVolatility / 0.03) * (marketReturns[i] + 0.02 * own()) + 0.0005 * (seed % 5);
    return { date: new Date(timestamp).toISOString().slice(0, 10), timestamp, price };
  });
}

function candidate(i: number, overrides: Partial<PortfolioCandidate> = {}): PortfolioCandidate {
  return {
    coinId: `coin-${i}`,
    symbol: `C${i}`,
    name: `Coin ${i}`,
    marketCap: 1e12 / (i + 1),
    prices: prices(i + 1, 0.02 + 0.002 * (i % 7)),
    ...overrides,
  };
}

function weightsOf(portfolio: Portfolio, snapshot: PortfolioSnapshot): number[] {
  return snapshot.coins.map(c => portfolio.holdings.find(h => h.coinId === c.coinId)?.weight ?? 0);
}

function sum(x: number[]): number {
  return x.reduce((s, v) => s + v, 0);
}

describe('buildPortfolios', () => {
  const stablecoin = candidate(2, { coinId: 'stable', prices: prices(99, 0.0003) });
  const withGap = candidate(4, { coinId: 'gappy', prices: prices(5, 0.02).filter((_, i) => i !== 50) });
  const candidates = Array.from({ length: 26 }, (_, i) =>
    i === 2 ? stablecoin : i === 4 ? withGap : candidate(i)
  );
  const snapshot = buildPortfolios(candidates)!;

  function windowInputs() {
    const returns = snapshot.coins.map(c => {
      const closes = candidates.find(x => x.coinId === c.coinId)!.prices.slice(-WINDOW_DAYS - 1).map(p => p.price);
      return closes.slice(1).map((p, t) => p / closes[t] - 1);
    });
    const rows = Array.from({ length: WINDOW_DAYS }, (_, t) => returns.map(r => r[t]));
    return { returns, rows, ...constantCorrelationShrinkage(rows) };
  }
  const portfolio = (strategy: Portfolio['strategy']) => snapshot.portfolios.find(p => p.strategy === strategy)!;

  it('takes the 20 largest coins with a full window and daily volatility of at least 0.5%', () => {
    const expected = candidates.filter(c => c.coinId !== 'stable' && c.coinId !== 'gappy').slice(0, 20);
    expect(snapshot.coins.map(c => c.coinId)).toEqual(expected.map(c => c.coinId));
    expect(snapshot.asOf).toBe(END);
    expect(snapshot.windowStart).toBe('2026-09-07');
    expect(snapshot.observations).toBe(WINDOW_DAYS);
  });

  it('estimates the covariance by constant-correlation shrinkage of the window returns', () => {
    const { covariance, shrinkage } = windowInputs();

    expect(snapshot.shrinkage).toBeCloseTo(shrinkage, 12);
    snapshot.coins.forEach((c, i) => expect(c.annualizedVolatility).toBeCloseTo(Math.sqrt(covariance[i][i] * 365.25), 12));
    const capWeights = weightsOf(portfolio('capWeight'), snapshot);
    expect(portfolio('capWeight').forecastVolatility).toBeCloseTo(Math.sqrt(portfolioVariance(capWeights, covariance) * 365.25), 12);
    expect(snapshot.averageCorrelation).toBeGreaterThan(0);
    expect(snapshot.averageCorrelation).toBeLessThan(1);
  });

  it('builds four fully invested long-only portfolios whose risk shares sum to one', () => {
    expect(snapshot.portfolios.map(p => p.strategy)).toEqual(['capWeight', 'minVarianceCapped', 'riskParity', 'maxSharpe']);
    for (const p of snapshot.portfolios) {
      expect(sum(p.holdings.map(h => h.weight))).toBeCloseTo(1, 10);
      expect(sum(p.holdings.map(h => h.riskShare))).toBeCloseTo(1, 10);
      expect(p.holdings.every(h => h.weight > 0)).toBe(true);
      expect(p.effectiveHoldings).toBeCloseTo(1 / sum(p.holdings.map(h => h.weight ** 2)), 12);
    }
  });

  it('weights by market cap, caps minimum variance at 20% and equalizes risk in risk parity', () => {
    const caps = snapshot.coins.map(c => c.marketCap);
    weightsOf(portfolio('capWeight'), snapshot).forEach((w, i) => expect(w).toBeCloseTo(caps[i] / sum(caps), 12));
    expect(Math.max(...portfolio('minVarianceCapped').holdings.map(h => h.weight))).toBeLessThanOrEqual(MAX_WEIGHT + 1e-12);
    expect(snapshot.maxWeight).toBe(MAX_WEIGHT);
    expect(portfolio('riskParity').holdings).toHaveLength(20);
    portfolio('riskParity').holdings.forEach(h => expect(h.riskShare).toBeCloseTo(1 / 20, 8));
    // Risk parity's weights are all under the cap, so capped minimum variance can't be riskier
    expect(portfolio('minVarianceCapped').forecastVolatility).toBeLessThanOrEqual(portfolio('riskParity').forecastVolatility);
  });

  it('takes the uncapped frontier point with the highest Sharpe ratio', () => {
    const { returns, covariance } = windowInputs();
    const means = returns.map(r => sum(r) / r.length);
    const ratio = (w: number[]) => sum(w.map((x, i) => x * means[i])) / Math.sqrt(portfolioVariance(w, covariance));
    const frontier = efficientFrontier(covariance, means, 25);
    const best = Math.max(...frontier.map(p => ratio(p.weights)));
    expect(ratio(weightsOf(portfolio('maxSharpe'), snapshot))).toBeCloseTo(best, 12);
  });

  it('reports each coin and portfolio return over the window, bought at its start and held', () => {
    const { returns } = windowInputs();
    const growth = returns.map(r => r.reduce((g, x) => g * (1 + x), 1));
    snapshot.coins.forEach((c, i) => expect(c.windowReturn).toBeCloseTo(growth[i] - 1, 12));
    for (const p of snapshot.portfolios) {
      const w = weightsOf(p, snapshot);
      expect(p.windowReturn).toBeCloseTo(sum(w.map((x, i) => x * growth[i])) - 1, 12);
    }
  });

  it('leaves out tokenized gold and loans by name', () => {
    const gold = candidate(1, { coinId: 'tether-gold' });
    const result = buildPortfolios([candidate(0), gold, ...Array.from({ length: 10 }, (_, i) => candidate(i + 2))])!;
    expect(result.coins.map(c => c.coinId)).not.toContain('tether-gold');
    expect(result.coins).toHaveLength(11);
  });

  it('ends the window on the last date most coins share, so one late coin drops out instead of moving it', () => {
    const late = candidate(1, { prices: prices(2, 0.02, '2026-12-05', WINDOW_DAYS + 4) });
    const result = buildPortfolios([candidate(0), late, ...Array.from({ length: 10 }, (_, i) => candidate(i + 2))])!;
    expect(result.asOf).toBe(END);
    expect(result.coins.map(c => c.coinId)).not.toContain('coin-1');
  });

  it('returns null when too few coins qualify for a 20% cap', () => {
    expect(buildPortfolios(Array.from({ length: 4 }, (_, i) => candidate(i)))).toBeNull();
    expect(buildPortfolios([])).toBeNull();
  });

});

describe('computePortfolios', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads the 40 largest coins from 92 days back and builds from them', async () => {
    const universe = Array.from({ length: 45 }, (_, i) => ({ id: `coin-${i}`, symbol: `c${i}`, name: `Coin ${i}`, market_cap: 1e12 / (i + 1) }));
    vi.mocked(getDailyPrices).mockImplementation(async (coinId) => prices(Number(coinId.split('-')[1]) + 1, 0.02));

    const snapshot = await computePortfolios(universe, Date.parse('2026-12-07T01:00:00Z'));

    expect(getDailyPrices).toHaveBeenCalledTimes(40);
    expect(getDailyPrices).toHaveBeenCalledWith('coin-0', '2026-09-06');
    expect(snapshot!.coins[0]).toMatchObject({ coinId: 'coin-0', symbol: 'C0', name: 'Coin 0', marketCap: 1e12 });
    expect(snapshot!.coins).toHaveLength(20);
  });
});

describe('getPortfolios', () => {
  it('reads the stored snapshot written by this version, and nothing from an older one', async () => {
    vi.mocked(getLatestPortfolios).mockResolvedValueOnce({ portfolios: { asOf: 'old' } as PortfolioSnapshot, version: PORTFOLIO_VERSION - 1, computedAt: 't' });
    await expect(getPortfolios()).resolves.toBeNull();

    const snapshot = { asOf: END } as PortfolioSnapshot;
    vi.mocked(getLatestPortfolios).mockResolvedValueOnce({ portfolios: snapshot, version: PORTFOLIO_VERSION, computedAt: 't' });
    await expect(getPortfolios()).resolves.toEqual(snapshot);
    // Cached for the hour
    await expect(getPortfolios()).resolves.toEqual(snapshot);
    expect(getLatestPortfolios).toHaveBeenCalledTimes(2);
  });
});
