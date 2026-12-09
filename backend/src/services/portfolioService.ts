import NodeCache from 'node-cache';
import { constantCorrelationShrinkage } from '../models/covariance';
import { efficientFrontier, minimumVariance, portfolioVariance, riskContributions, riskParity } from '../models/portfolio';
import { mean, moments, simpleReturns } from '../models/returns';
import { getDailyPrices, StoredPrice } from '../repositories/priceHistoryRepository';
import { getLatestPortfolios } from '../repositories/coinMetricsRepository';

// Long-only portfolios of the largest coins, set up as in validation/scripts/portfolio_backtest.py and the
// minimum-variance weight cap study: the 20 largest coins by market cap whose daily volatility over the last 90 days is
// at least 0.5%, which leaves out stablecoins and tokenized funds, and constant-correlation shrinkage throughout.
export const PORTFOLIO_VERSION = 1;

// Tokenized gold and loans move enough to pass the volatility screen, and minimum variance would hold them as its
// least volatile assets, so they are left out by name
export const TOKENIZED_ASSETS = new Set(['tether-gold', 'pax-gold', 'figure-heloc']);

export const PORTFOLIO_SIZE = 20;
export const WINDOW_DAYS = 90;
export const MIN_DAILY_VOLATILITY = 0.005;
export const MAX_WEIGHT = 0.2;
const FRONTIER_POINTS = 25;
const DAYS_PER_YEAR = 365.25;
const MS_PER_DAY = 86_400_000;

export type PortfolioStrategy = 'capWeight' | 'minVarianceCapped' | 'riskParity' | 'maxSharpe';

export interface PortfolioCandidate {
  coinId: string;
  symbol: string;
  name: string;
  marketCap: number;
  prices: StoredPrice[];
}

export interface PortfolioCoin {
  coinId: string;
  symbol: string;
  name: string;
  marketCap: number;
  annualizedVolatility: number;
  // Close to close over the window
  windowReturn: number;
}

export interface PortfolioHolding {
  coinId: string;
  weight: number;
  riskShare: number;
}

export interface Portfolio {
  strategy: PortfolioStrategy;
  // Coins with a weight of zero are left out
  holdings: PortfolioHolding[];
  forecastVolatility: number;
  // Bought at the start of the window and held to its end; hindsight, not a forecast
  windowReturn: number;
  effectiveHoldings: number;
}

export interface PortfolioSnapshot {
  asOf: string;
  windowStart: string;
  observations: number;
  maxWeight: number;
  shrinkage: number;
  averageCorrelation: number;
  coins: PortfolioCoin[];
  portfolios: Portfolio[];
}

function dateDaysBefore(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * MS_PER_DAY).toISOString().slice(0, 10);
}

// The window's returns when the coin has a close on every day of it, else null
function windowReturns(prices: StoredPrice[], dates: string[]): number[] | null {
  const byDate = new Map(prices.map(p => [p.date, p.price]));
  const closes = dates.map(d => byDate.get(d));
  if (closes.some(c => c === undefined || c <= 0)) return null;
  return simpleReturns(closes as number[]);
}

// The last close date most candidates share, so one coin's late or early close doesn't move everyone's window
function windowEnd(candidates: PortfolioCandidate[]): string | null {
  const counts = new Map<string, number>();
  for (const c of candidates) {
    const last = c.prices[c.prices.length - 1]?.date;
    if (last) counts.set(last, (counts.get(last) ?? 0) + 1);
  }
  let end: string | null = null;
  for (const [date, count] of counts) {
    if (end === null || count > counts.get(end)! || (count === counts.get(end)! && date > end)) end = date;
  }
  return end;
}

// Candidates come largest first
export function buildPortfolios(candidates: PortfolioCandidate[]): PortfolioSnapshot | null {
  const asOf = windowEnd(candidates);
  if (!asOf) return null;
  const dates = Array.from({ length: WINDOW_DAYS + 1 }, (_, i) => dateDaysBefore(asOf, WINDOW_DAYS - i));

  const chosen: { candidate: PortfolioCandidate; returns: number[] }[] = [];
  for (const candidate of candidates) {
    if (TOKENIZED_ASSETS.has(candidate.coinId)) continue;
    const returns = windowReturns(candidate.prices, dates);
    if (!returns || moments(returns).standardDeviation < MIN_DAILY_VOLATILITY) continue;
    chosen.push({ candidate, returns });
    if (chosen.length === PORTFOLIO_SIZE) break;
  }
  // Too few coins for a cap of MAX_WEIGHT to be feasible
  if (chosen.length * MAX_WEIGHT < 1) return null;

  const rows = Array.from({ length: WINDOW_DAYS }, (_, t) => chosen.map(c => c.returns[t]));
  const { covariance, shrinkage } = constantCorrelationShrinkage(rows);
  const means = chosen.map(c => mean(c.returns));
  const volatility = covariance.map((row, i) => Math.sqrt(row[i]));

  const caps = chosen.map(c => c.candidate.marketCap);
  const totalCap = caps.reduce((s, v) => s + v, 0);
  // The frontier point with the highest mean over volatility, with a zero risk-free rate
  const frontier = efficientFrontier(covariance, means, FRONTIER_POINTS);
  const sharpe = (w: number[]) => means.reduce((s, m, i) => s + m * w[i], 0) / Math.sqrt(portfolioVariance(w, covariance));
  const maxSharpe = frontier.reduce((best, p) => (sharpe(p.weights) > sharpe(best.weights) ? p : best)).weights;

  const weightsByStrategy: [PortfolioStrategy, number[]][] = [
    ['capWeight', caps.map(c => c / totalCap)],
    ['minVarianceCapped', minimumVariance(covariance, MAX_WEIGHT)],
    ['riskParity', riskParity(covariance)],
    ['maxSharpe', maxSharpe],
  ];

  const growth = chosen.map(c => c.returns.reduce((g, r) => g * (1 + r), 1));
  let correlationSum = 0;
  const n = chosen.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) if (i !== j) correlationSum += covariance[i][j] / (volatility[i] * volatility[j]);
  }

  return {
    asOf,
    windowStart: dates[0],
    observations: WINDOW_DAYS,
    maxWeight: MAX_WEIGHT,
    shrinkage,
    averageCorrelation: correlationSum / (n * (n - 1)),
    coins: chosen.map(({ candidate }, i) => ({
      coinId: candidate.coinId,
      symbol: candidate.symbol,
      name: candidate.name,
      marketCap: candidate.marketCap,
      annualizedVolatility: volatility[i] * Math.sqrt(DAYS_PER_YEAR),
      windowReturn: growth[i] - 1,
    })),
    portfolios: weightsByStrategy.map(([strategy, weights]) => {
      const shares = riskContributions(weights, covariance);
      return {
        strategy,
        holdings: chosen
          .map(({ candidate }, i) => ({ coinId: candidate.coinId, weight: weights[i], riskShare: shares[i] }))
          .filter(h => h.weight > 0),
        forecastVolatility: Math.sqrt(portfolioVariance(weights, covariance) * DAYS_PER_YEAR),
        windowReturn: weights.reduce((s, w, i) => s + w * growth[i], 0) - 1,
        effectiveHoldings: 1 / weights.reduce((s, w) => s + w * w, 0),
      };
    }),
  };
}

export interface UniverseCoin {
  id: string;
  symbol: string;
  name: string;
  market_cap: number;
}

// Stablecoins and coins with gaps drop out, so the 20 come from a few more of the largest
const CANDIDATES = 40;

export async function computePortfolios(universe: UniverseCoin[], now = Date.now()): Promise<PortfolioSnapshot | null> {
  // Two extra days cover a close that hasn't been ingested yet
  const from = new Date(now - (WINDOW_DAYS + 2) * MS_PER_DAY).toISOString().slice(0, 10);
  const candidates: PortfolioCandidate[] = [];
  for (const coin of universe.slice(0, CANDIDATES)) {
    const prices = await getDailyPrices(coin.id, from);
    candidates.push({ coinId: coin.id, symbol: coin.symbol.toUpperCase(), name: coin.name, marketCap: coin.market_cap, prices });
  }
  return buildPortfolios(candidates);
}

const cache = new NodeCache({ stdTTL: 3600 });

// Computed only by the nightly compute-metrics job; null until it has run with this version
export async function getPortfolios(): Promise<PortfolioSnapshot | null> {
  const cached = cache.get<PortfolioSnapshot>('portfolios');
  if (cached) return cached;

  const stored = await getLatestPortfolios();
  const snapshot = stored?.version === PORTFOLIO_VERSION ? stored.portfolios : null;
  if (snapshot) cache.set('portfolios', snapshot);
  return snapshot;
}
