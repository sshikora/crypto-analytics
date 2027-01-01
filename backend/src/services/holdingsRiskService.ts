import NodeCache from 'node-cache';
import { constantCorrelationShrinkage, sampleCovariance } from '../models/covariance';
import { portfolioVariance, riskContributions } from '../models/portfolio';
import { rollingVolatility } from '../models/realizedVolatility';
import { simpleReturns } from '../models/returns';
import { filteredHistoricalTailRisk, fitFilteredModel } from '../models/valueAtRisk';
import { christoffersenTest, conditionalCoverageTest, kupiecTest, varExceptions } from '../models/varBacktest';
import { getDailyPrices, StoredPrice } from '../repositories/priceHistoryRepository';
import { getUserHoldings } from './holdingsService';
import type { VarBacktest } from './riskService';

// The risk of the portfolio a user holds now: today's weights applied to each past day's returns, which is how a
// position's risk is usually measured, rather than the returns of whatever the user held then.
// validation/cql_validation/holdings.py is the reference.

export const HISTORY_DAYS = 365;
export const VOLATILITY_WINDOW = 90;
export const VAR_WINDOW = 180;
const MIN_BACKTEST_DAYS = 60;
const VAR_CONFIDENCE = 0.95;
const BACKTEST_SIGNIFICANCE = 0.05;
// Tokenized funds priced at exactly 1 move only by rounding, around 1e-16 a day; below this a coin counts as flat,
// with no volatility and no correlation
export const FLAT_DAILY_VOLATILITY = 1e-8;
const DAYS_PER_YEAR = 365.25;
const MS_PER_DAY = 86_400_000;
export const BENCHMARK_COIN = 'bitcoin';

export interface HoldingPrices {
  coinId: string;
  quantity: number;
  prices: StoredPrice[];
}

export interface HoldingRisk {
  coinId: string;
  quantity: number;
  price: number;
  value: number;
  weight: number;
  // Days in the measured span without a close, where the last one was carried forward
  filledDays: number;
  annualizedVolatility: number | null;
  // Share of the portfolio's variance; null when the portfolio doesn't move
  riskShare: number | null;
}

export interface HoldingsVolatility {
  windowDays: number;
  annualizedVolatility: number;
  // Weighted average of the coins' volatilities over the portfolio's; 1 means no diversification
  diversificationRatio: number | null;
  averageCorrelation: number | null;
  shrinkage: number;
  // Sample correlations over the window in the order of `holdings`; null for a flat coin
  correlations: (number | null)[][];
  betaToBitcoin: number | null;
  correlationToBitcoin: number | null;
  bitcoinAnnualizedVolatility: number;
}

export interface HoldingsValueAtRisk {
  windowDays: number;
  confidence: number;
  valueAtRisk: number;
  expectedShortfall: number;
  valueAtRiskUsd: number;
  expectedShortfallUsd: number;
  backtest: VarBacktest;
  // The same amount held in Bitcoin alone
  bitcoinValueAtRisk: number;
  bitcoinValueAtRiskUsd: number;
}

export interface HoldingsRisk {
  asOf: string;
  value: number;
  // Daily returns in the span every holding and Bitcoin have history for, up to a year
  observations: number;
  effectiveHoldings: number;
  // Largest first
  holdings: HoldingRisk[];
  // Null with less than VOLATILITY_WINDOW days of common history
  volatility: HoldingsVolatility | null;
  // Null with too little history to backtest, or a portfolio that was flat for a whole window
  valueAtRisk: HoldingsValueAtRisk | null;
}

function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * MS_PER_DAY).toISOString().slice(0, 10);
}

// Daily closes from the latest first close any series has to the earliest last one, at most HISTORY_DAYS of them.
// A coin whose newest close is late holds everyone back a day rather than being valued at a stale price. CoinGecko
// skips days when thinly traded coins and tokenized funds don't trade, so a missing day carries the last close forward,
// counted in `filled`.
function alignedCloses(series: StoredPrice[][]): { dates: string[]; closes: number[][]; filled: number[] } | null {
  if (series.some(s => s.length === 0)) return null;
  const latest = (a: string, b: string) => (a > b ? a : b);
  const end = series.map(s => s[s.length - 1].date).reduce((a, b) => (a < b ? a : b));
  const start = series.map(s => s[0].date).reduce(latest, daysBefore(end, HISTORY_DAYS - 1));
  if (start > end) return null;

  const dates: string[] = [];
  for (let day = end; day >= start; day = daysBefore(day, 1)) dates.push(day);
  dates.reverse();

  const filled = series.map(() => 0);
  const closes = series.map((s, k) => {
    let next = 0;
    let last = 0;
    return dates.map(day => {
      let traded = false;
      for (; next < s.length && s[next].date <= day; next++) {
        last = s[next].price;
        traded = s[next].date === day;
      }
      if (!traded) filled[k]++;
      return last;
    });
  });
  return { dates, closes, filled };
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

// Covariance with the maximum-likelihood divisor, as constantCorrelationShrinkage uses
function covariance(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  return a.reduce((s, x, i) => s + (x - ma) * (b[i] - mb), 0) / a.length;
}

// Constant-correlation shrinkage over the coins that move; a flat coin's row and column stay zero, since its
// correlations are rounding noise and would distort the average the shrinkage targets
function shrunkCovariance(rows: number[][], moving: number[]): { covariance: number[][]; shrinkage: number } {
  const n = rows[0].length;
  const full = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  if (moving.length === 0) return { covariance: full, shrinkage: 0 };
  const sub = rows.map(row => moving.map(i => row[i]));
  let shrinkage = 0;
  let cov: number[][];
  if (moving.length === 1) {
    const column = sub.map(r => r[0]);
    cov = [[covariance(column, column)]];
  } else {
    ({ covariance: cov, shrinkage } = constantCorrelationShrinkage(sub));
  }
  moving.forEach((i, a) => moving.forEach((j, b) => (full[i][j] = cov[a][b])));
  return { covariance: full, shrinkage };
}

function measureVolatility(
  coinReturns: number[][],
  bitcoinReturns: number[],
  weights: number[]
): { volatility: HoldingsVolatility; coinVolatility: number[]; riskShares: (number | null)[] } {
  const rows = Array.from({ length: VOLATILITY_WINDOW }, (_, t) => coinReturns.map(r => r[r.length - VOLATILITY_WINDOW + t]));
  const bitcoin = bitcoinReturns.slice(-VOLATILITY_WINDOW);
  const sample = sampleCovariance(rows);
  const moving = sample.map((row, i) => i).filter(i => Math.sqrt(sample[i][i]) >= FLAT_DAILY_VOLATILITY);
  const isMoving = new Set(moving);

  const { covariance: cov, shrinkage } = shrunkCovariance(rows, moving);
  const variance = portfolioVariance(weights, cov);
  const sd = cov.map((row, i) => Math.sqrt(row[i]));
  const shares = variance > 0 ? riskContributions(weights, cov) : null;

  const correlations = sample.map((row, i) =>
    row.map((v, j) => (isMoving.has(i) && isMoving.has(j) ? v / Math.sqrt(sample[i][i] * sample[j][j]) : null))
  );
  let correlationSum = 0;
  for (const i of moving) for (const j of moving) if (i !== j) correlationSum += correlations[i][j]!;
  const pairs = moving.length * (moving.length - 1);

  const portfolioReturns = rows.map(row => dot(row, weights));
  const bitcoinVariance = covariance(bitcoin, bitcoin);
  const withBitcoin = covariance(portfolioReturns, bitcoin);
  const returnVariance = covariance(portfolioReturns, portfolioReturns);
  const annualize = (daily: number) => daily * Math.sqrt(DAYS_PER_YEAR);

  return {
    volatility: {
      windowDays: VOLATILITY_WINDOW,
      annualizedVolatility: annualize(Math.sqrt(variance)),
      diversificationRatio: variance > 0 ? dot(weights, sd) / Math.sqrt(variance) : null,
      averageCorrelation: pairs > 0 ? correlationSum / pairs : null,
      shrinkage,
      correlations,
      betaToBitcoin: withBitcoin / bitcoinVariance,
      correlationToBitcoin: returnVariance > 0 ? withBitcoin / Math.sqrt(returnVariance * bitcoinVariance) : null,
      bitcoinAnnualizedVolatility: annualize(Math.sqrt(bitcoinVariance)),
    },
    coinVolatility: sd.map(annualize),
    riskShares: weights.map((_, i) => shares?.[i] ?? null),
  };
}

function measureValueAtRisk(portfolioReturns: number[], bitcoinReturns: number[], value: number): HoldingsValueAtRisk | null {
  if (portfolioReturns.length < VAR_WINDOW + MIN_BACKTEST_DAYS) return null;
  if (rollingVolatility(portfolioReturns, VAR_WINDOW).some(v => v !== null && v < FLAT_DAILY_VOLATILITY)) return null;

  const alpha = 1 - VAR_CONFIDENCE;
  const risk = filteredHistoricalTailRisk(fitFilteredModel(portfolioReturns.slice(-VAR_WINDOW)), alpha);
  const bitcoin = filteredHistoricalTailRisk(fitFilteredModel(bitcoinReturns.slice(-VAR_WINDOW)), alpha);
  const [hits] = varExceptions(portfolioReturns, [alpha], VAR_WINDOW, 'filteredHistorical');
  const kupiec = kupiecTest(hits, alpha);
  const conditionalCoverage = conditionalCoverageTest(hits, alpha);

  return {
    windowDays: VAR_WINDOW,
    confidence: VAR_CONFIDENCE,
    valueAtRisk: risk.valueAtRisk,
    expectedShortfall: risk.expectedShortfall,
    valueAtRiskUsd: risk.valueAtRisk * value,
    expectedShortfallUsd: risk.expectedShortfall * value,
    backtest: {
      days: hits.length,
      exceptions: hits.filter(Boolean).length,
      expectedExceptions: hits.length * alpha,
      kupiecPValue: kupiec.pValue,
      christoffersenPValue: christoffersenTest(hits).pValue,
      conditionalCoveragePValue: conditionalCoverage.pValue,
      passes: kupiec.pValue >= BACKTEST_SIGNIFICANCE && conditionalCoverage.pValue >= BACKTEST_SIGNIFICANCE,
    },
    bitcoinValueAtRisk: bitcoin.valueAtRisk,
    bitcoinValueAtRiskUsd: bitcoin.valueAtRisk * value,
  };
}

// Null when the holdings' and Bitcoin's histories don't overlap
export function measureHoldings(holdings: HoldingPrices[], bitcoin: StoredPrice[]): HoldingsRisk | null {
  const aligned = alignedCloses([...holdings.map(h => h.prices), bitcoin]);
  if (!aligned) return null;
  const { dates, closes, filled } = aligned;
  const coinCloses = closes.slice(0, holdings.length);

  const prices = coinCloses.map(c => c[c.length - 1]);
  const values = holdings.map((h, i) => h.quantity * prices[i]);
  const value = values.reduce((s, v) => s + v, 0);
  const weights = values.map(v => v / value);

  const coinReturns = coinCloses.map(simpleReturns);
  const bitcoinReturns = simpleReturns(closes[holdings.length]);
  const observations = dates.length - 1;
  const measured = observations >= VOLATILITY_WINDOW ? measureVolatility(coinReturns, bitcoinReturns, weights) : null;
  const portfolioReturns = bitcoinReturns.map((_, t) => coinReturns.reduce((s, r, i) => s + weights[i] * r[t], 0));

  const rows: HoldingRisk[] = holdings.map((h, i) => ({
    coinId: h.coinId,
    quantity: h.quantity,
    price: prices[i],
    value: values[i],
    weight: weights[i],
    filledDays: filled[i],
    annualizedVolatility: measured ? measured.coinVolatility[i] : null,
    riskShare: measured ? measured.riskShares[i] : null,
  }));
  const order = rows.map((_, i) => i).sort((a, b) => values[b] - values[a]);
  const volatility = measured
    ? { ...measured.volatility, correlations: order.map(i => order.map(j => measured.volatility.correlations[i][j])) }
    : null;

  return {
    asOf: dates[dates.length - 1],
    value,
    observations,
    effectiveHoldings: 1 / weights.reduce((s, w) => s + w * w, 0),
    holdings: order.map(i => rows[i]),
    volatility,
    valueAtRisk: measureValueAtRisk(portfolioReturns, bitcoinReturns, value),
  };
}

const cache = new NodeCache({ stdTTL: 3600 });

// Prices change once a day, so the same holdings give the same figures for the hour the cache keeps them
export async function getHoldingsRisk(userId: string, now = Date.now()): Promise<HoldingsRisk | null> {
  const { holdings, updatedAt } = await getUserHoldings(userId);
  if (holdings.length === 0) return null;

  const key = `${userId}:${updatedAt}`;
  const cached = cache.get<HoldingsRisk>(key);
  if (cached) return cached;

  // Two extra days cover a close that hasn't been ingested yet
  const from = new Date(now - (HISTORY_DAYS + 2) * MS_PER_DAY).toISOString().slice(0, 10);
  const [bitcoin, ...series] = await Promise.all([
    getDailyPrices(BENCHMARK_COIN, from),
    ...holdings.map(h => getDailyPrices(h.coinId, from)),
  ]);
  const risk = measureHoldings(
    holdings.map((h, i) => ({ ...h, prices: series[i] })),
    bitcoin
  );
  if (risk) cache.set(key, risk);
  return risk;
}
