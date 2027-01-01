import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StoredPrice, getDailyPrices } from '../repositories/priceHistoryRepository';
import { getHoldingsRisk, HoldingPrices, measureHoldings } from './holdingsRiskService';
import { getUserHoldings } from './holdingsService';
import { varExceptions } from '../models/varBacktest';

vi.mock('../repositories/priceHistoryRepository');
vi.mock('./holdingsService');

interface Fixture {
  dates: string[];
  timestamps: number[];
  holdings: { coinId: string; quantity: number; prices: number[] }[];
  reference: {
    value: number;
    weights: number[];
    prices: number[];
    annualizedVolatility: number;
    coinVolatility: number[];
    riskShares: number[];
    diversificationRatio: number;
    averageCorrelation: number;
    shrinkage: number;
    correlations: (number | null)[][];
    effectiveHoldings: number;
    betaToBitcoin: number;
    correlationToBitcoin: number;
    bitcoinAnnualizedVolatility: number;
    valueAtRisk: number;
    expectedShortfall: number;
    bitcoinValueAtRisk: number;
    exceptions: number[];
    backtestDays: number;
    kupiecPValue: number;
    christoffersenPValue: number;
  };
}

const fixture = JSON.parse(
  readFileSync(join(__dirname, '..', 'test', 'fixtures', 'holdings', 'holdings_daily.json'), 'utf8')
) as Fixture;
const ref = fixture.reference;

const stored = (prices: number[]): StoredPrice[] =>
  prices.map((price, i) => ({ date: fixture.dates[i], timestamp: fixture.timestamps[i], price }));
const holdings: HoldingPrices[] = fixture.holdings.map(h => ({ coinId: h.coinId, quantity: h.quantity, prices: stored(h.prices) }));
const bitcoin = holdings[0].prices;
const relativeError = (actual: number, expected: number) => Math.abs(actual - expected) / Math.abs(expected);

describe('holdings risk against the Python reference (six real coins)', () => {
  const risk = measureHoldings(holdings, bitcoin)!;
  // Figures come back largest holding first; the reference is in input order
  const byCoin = new Map(risk.holdings.map(h => [h.coinId, h]));
  const inputOrder = fixture.holdings.map(h => byCoin.get(h.coinId)!);

  it('values each holding at the last close', () => {
    expect(risk.asOf).toBe(fixture.dates[fixture.dates.length - 1]);
    expect(risk.observations).toBe(fixture.dates.length - 1);
    expect(relativeError(risk.value, ref.value)).toBeLessThan(1e-14);
    inputOrder.forEach((h, i) => {
      expect(h.price).toBe(ref.prices[i]);
      expect(relativeError(h.weight, ref.weights[i])).toBeLessThan(1e-13);
    });
    expect(risk.holdings.map(h => h.value)).toEqual([...risk.holdings.map(h => h.value)].sort((a, b) => b - a));
    expect(relativeError(risk.effectiveHoldings, ref.effectiveHoldings)).toBeLessThan(1e-13);
  });

  it('matches volatility, risk shares and diversification', () => {
    const v = risk.volatility!;
    expect(relativeError(v.annualizedVolatility, ref.annualizedVolatility)).toBeLessThan(1e-12);
    expect(Math.abs(v.shrinkage - ref.shrinkage)).toBeLessThan(1e-12);
    expect(relativeError(v.diversificationRatio!, ref.diversificationRatio)).toBeLessThan(1e-12);
    expect(relativeError(v.averageCorrelation!, ref.averageCorrelation)).toBeLessThan(1e-12);
    inputOrder.forEach((h, i) => {
      expect(Math.abs(h.annualizedVolatility! - ref.coinVolatility[i])).toBeLessThan(1e-12);
      expect(Math.abs(h.riskShare! - ref.riskShares[i])).toBeLessThan(1e-12);
    });
  });

  it('leaves the flat fund out of volatility and correlation', () => {
    const fund = byCoin.get('blackrock-usd-institutional-digital-liquidity-fund')!;
    expect(fund.annualizedVolatility).toBe(0);
    expect(fund.riskShare).toBe(0);
    const position = risk.holdings.indexOf(fund);
    expect(risk.volatility!.correlations[position].every(c => c === null)).toBe(true);
  });

  it('matches the correlations, in the order of the holdings', () => {
    const order = risk.holdings.map(h => fixture.holdings.findIndex(f => f.coinId === h.coinId));
    risk.volatility!.correlations.forEach((row, a) =>
      row.forEach((c, b) => {
        const expected = ref.correlations[order[a]][order[b]];
        if (expected === null) expect(c).toBeNull();
        else expect(Math.abs(c! - expected)).toBeLessThan(1e-12);
      })
    );
  });

  it('matches the comparison with Bitcoin', () => {
    const v = risk.volatility!;
    expect(relativeError(v.betaToBitcoin!, ref.betaToBitcoin)).toBeLessThan(1e-12);
    expect(relativeError(v.correlationToBitcoin!, ref.correlationToBitcoin)).toBeLessThan(1e-12);
    expect(relativeError(v.bitcoinAnnualizedVolatility, ref.bitcoinAnnualizedVolatility)).toBeLessThan(1e-12);
  });

  // The GARCH fits use different optimizers, so the tolerance is the one the single-coin VaR test uses
  it('matches the filtered historical VaR, in dollars too, and its backtest', () => {
    const v = risk.valueAtRisk!;
    expect(v.confidence).toBe(0.95);
    expect(relativeError(v.valueAtRisk, ref.valueAtRisk)).toBeLessThan(1e-5);
    expect(relativeError(v.expectedShortfall, ref.expectedShortfall)).toBeLessThan(1e-5);
    expect(v.valueAtRiskUsd).toBeCloseTo(v.valueAtRisk * risk.value, 8);
    expect(v.expectedShortfallUsd).toBeCloseTo(v.expectedShortfall * risk.value, 8);
    expect(relativeError(v.bitcoinValueAtRisk, ref.bitcoinValueAtRisk)).toBeLessThan(1e-5);
    expect(v.bitcoinValueAtRiskUsd).toBeCloseTo(v.bitcoinValueAtRisk * risk.value, 8);

    expect(v.backtest.days).toBe(ref.backtestDays);
    expect(v.backtest.exceptions).toBe(ref.exceptions.length);
    expect(Math.abs(v.backtest.kupiecPValue - ref.kupiecPValue)).toBeLessThan(1e-10);
    expect(Math.abs(v.backtest.christoffersenPValue - ref.christoffersenPValue)).toBeLessThan(1e-10);
  });

  it('flags the same days as the reference', () => {
    const weights = fixture.holdings.map((_, i) => ref.weights[i]);
    const returns = bitcoin.slice(1).map((_, t) =>
      fixture.holdings.reduce((s, h, i) => s + weights[i] * (h.prices[t + 1] / h.prices[t] - 1), 0)
    );
    const [hits] = varExceptions(returns, [0.05], 180, 'filteredHistorical');
    expect(hits.flatMap((h, i) => (h ? [i] : []))).toEqual(ref.exceptions);
  });
});

describe('holdings risk edge cases', () => {
  it("gives a Bitcoin-only portfolio Bitcoin's own figures", () => {
    const risk = measureHoldings([{ coinId: 'bitcoin', quantity: 2, prices: bitcoin }], bitcoin)!;
    const v = risk.volatility!;

    expect(risk.holdings[0]).toMatchObject({ weight: 1, riskShare: 1 });
    expect(v.diversificationRatio).toBeCloseTo(1, 12);
    expect(v.betaToBitcoin).toBeCloseTo(1, 12);
    expect(v.annualizedVolatility).toBeCloseTo(v.bitcoinAnnualizedVolatility, 12);
    expect(v.averageCorrelation).toBeNull();
    expect(risk.valueAtRisk!.valueAtRisk).toBeCloseTo(risk.valueAtRisk!.bitcoinValueAtRisk, 12);
    expect(risk.effectiveHoldings).toBe(1);
  });

  it('has no volatility or VaR for a portfolio that never moves', () => {
    const fund = holdings[5];
    const risk = measureHoldings([fund], bitcoin)!;

    expect(risk.value).toBeCloseTo(2000, 10);
    expect(risk.volatility).toMatchObject({ annualizedVolatility: 0, diversificationRatio: null, correlationToBitcoin: null });
    expect(risk.holdings[0].riskShare).toBeNull();
    expect(risk.valueAtRisk).toBeNull();
  });

  it('measures only the days every holding has, ending at the latest close they share', () => {
    // Solana's newest close is missing, so everyone is valued a day earlier; Ethereum starts 300 days before the end
    const solana = { ...holdings[2], prices: holdings[2].prices.slice(0, -1) };
    const ethereum = { ...holdings[1], prices: holdings[1].prices.slice(-301) };
    const risk = measureHoldings([holdings[0], ethereum, solana], bitcoin)!;

    expect(risk.asOf).toBe(fixture.dates[fixture.dates.length - 2]);
    expect(risk.observations).toBe(299);
    expect(risk.holdings.find(h => h.coinId === 'solana')!.price).toBe(fixture.holdings[2].prices.at(-2));
    expect(risk.volatility).not.toBeNull();
    expect(risk.valueAtRisk!.backtest.days).toBe(299 - 180);
  });

  it('carries the last close over missing days, as if the price had not moved', () => {
    // Ethereum without 12 days in the middle, as CoinGecko leaves out days a coin doesn't trade
    const missing = new Set(fixture.dates.slice(200, 212));
    const gappy = { ...holdings[1], prices: holdings[1].prices.filter(p => !missing.has(p.date)) };
    const carried = {
      ...holdings[1],
      prices: holdings[1].prices.map(p => (missing.has(p.date) ? { ...p, price: holdings[1].prices[199].price } : p)),
    };

    const withGap = measureHoldings([holdings[0], gappy], bitcoin)!;
    const flatDays = measureHoldings([holdings[0], carried], bitcoin)!;
    const { filledDays, ...ethereum } = withGap.holdings.find(h => h.coinId === 'ethereum')!;

    expect(filledDays).toBe(12);
    expect(withGap.observations).toBe(fixture.dates.length - 1);
    expect(ethereum).toEqual({ ...flatDays.holdings.find(h => h.coinId === 'ethereum')!, filledDays: undefined });
    expect(withGap.volatility).toEqual(flatDays.volatility);
    expect(withGap.valueAtRisk).toEqual(flatDays.valueAtRisk);
    expect(withGap.holdings.find(h => h.coinId === 'bitcoin')!.filledDays).toBe(0);
  });

  it('skips VaR without enough history to backtest it, and volatility without 90 days', () => {
    const recent = (days: number) => holdings.slice(0, 2).map(h => ({ ...h, prices: h.prices.slice(-days) }));

    expect(measureHoldings(recent(240), bitcoin)!.valueAtRisk).toBeNull();
    expect(measureHoldings(recent(241), bitcoin)!.valueAtRisk).not.toBeNull();
    const short = measureHoldings(recent(90), bitcoin)!;
    expect(short.volatility).toBeNull();
    expect(short.holdings[0]).toMatchObject({ annualizedVolatility: null, riskShare: null });
  });

  it('returns null when the prices share no day', () => {
    expect(measureHoldings([{ coinId: 'solana', quantity: 1, prices: [] }], bitcoin)).toBeNull();
  });
});

describe('getHoldingsRisk', () => {
  const NOW = Date.parse('2026-10-22T12:00:00Z');

  beforeEach(() => {
    vi.clearAllMocks();
    const pricesByCoin = new Map(holdings.map(h => [h.coinId, h.prices]));
    vi.mocked(getDailyPrices).mockImplementation(async coinId => pricesByCoin.get(coinId) ?? []);
  });

  it('is null for a user without holdings', async () => {
    vi.mocked(getUserHoldings).mockResolvedValue({ holdings: [], updatedAt: null });

    await expect(getHoldingsRisk('user-empty', NOW)).resolves.toBeNull();
    expect(getDailyPrices).not.toHaveBeenCalled();
  });

  it("loads a year of the user's coins and Bitcoin, then reuses the result until the holdings change", async () => {
    vi.mocked(getUserHoldings).mockResolvedValue({
      holdings: [{ coinId: 'ethereum', quantity: 8 }, { coinId: 'solana', quantity: 120 }],
      updatedAt: '2026-10-22T10:00:00.000Z',
    });

    const risk = await getHoldingsRisk('user-1', NOW);
    expect(risk!.holdings.map(h => h.coinId)).toEqual(['ethereum', 'solana']);
    expect(vi.mocked(getDailyPrices).mock.calls.map(c => c[0]).sort()).toEqual(['bitcoin', 'ethereum', 'solana']);
    expect(new Set(vi.mocked(getDailyPrices).mock.calls.map(c => c[1]))).toEqual(new Set(['2025-10-20']));

    await getHoldingsRisk('user-1', NOW);
    expect(getDailyPrices).toHaveBeenCalledTimes(3);

    vi.mocked(getUserHoldings).mockResolvedValue({
      holdings: [{ coinId: 'ethereum', quantity: 9 }],
      updatedAt: '2026-10-22T11:00:00.000Z',
    });
    const changed = await getHoldingsRisk('user-1', NOW);
    expect(changed!.holdings).toHaveLength(1);
    expect(getDailyPrices).toHaveBeenCalledTimes(5);
  });
});
