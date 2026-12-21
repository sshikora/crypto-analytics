import { describe, expect, it } from 'vitest';
import { AGENT_TOOLS } from './tools';
import { fixtureData } from './fixtureData';
import { agentSnapshot } from '../test/agentSnapshot';

const snapshot = agentSnapshot();
const data = fixtureData(snapshot);
const tool = (name: string) => AGENT_TOOLS.find(t => t.name === name)!;
const run = (name: string, input: Record<string, unknown>) => tool(name).run(tool(name).inputSchema.parse(input), data);

describe('agent tools', () => {
  it('finds coins by ticker, id or name, exact matches first', async () => {
    expect(await run('find_coin', { query: 'sol' })).toEqual({
      matches: [{ coinId: 'solana', symbol: 'SOL', name: 'Solana', rank: 6 }],
    });
    const bitcoin = (await run('find_coin', { query: 'Bitcoin' })) as { matches: { coinId: string }[] };
    expect(bitcoin.matches.map(m => m.coinId)).toEqual(['bitcoin', 'bitcoin-cash']);
    expect(await run('find_coin', { query: 'dogecoin' })).toEqual({ matches: [] });
  });

  it('refuses a coin id that find_coin would not return', async () => {
    await expect(run('get_risk_summary', { coinId: 'notacoin' })).rejects.toThrow(/Unknown coinId "notacoin"/);
  });

  it('reports risk figures as labelled percentages taken from the stored summary', async () => {
    const out = (await run('get_risk_summary', { coinId: 'solana' })) as any;
    const stored = snapshot.riskSummaries.solana;
    const fhs95 = stored.valueAtRisk!.levels.find(l => l.confidence === 0.95)!.methods.find(m => m.method === 'filteredHistorical')!;

    expect(out.coin.symbol).toBe('SOL');
    expect(out.asOf).toBe(stored.asOf);
    // Stored volatilities are already percentages; VaR and drawdowns are fractions
    expect(out.realizedVolatility.find((v: any) => v.windowDays === 30).annualizedPct).toBeCloseTo(
      stored.realizedVolatility.find(v => v.windowDays === 30)!.annualizedVolatility!,
      1
    );
    const level95 = out.oneDayValueAtRisk.levels.find((l: any) => l.confidencePct === 95);
    expect(level95.methods.find((m: any) => m.method === 'filteredHistorical').valueAtRiskPct).toBeCloseTo(fhs95.valueAtRisk * 100, 1);
    expect(out.performance.maxDrawdownPct).toBeCloseTo(stored.performance!.drawdown.maxDrawdown * 100, 1);
    // The daily series behind the charts stay out of the tool result
    expect(JSON.stringify(out)).not.toContain('conditionalVolatility');
    expect(JSON.stringify(out).length).toBeLessThan(4000);
  });

  it('gives the live quote and returns from the stored daily closes', async () => {
    const out = (await run('get_price', { coinId: 'bitcoin' })) as any;
    const stored = snapshot.prices!.bitcoin;
    const closes = stored.closes;
    const latest = closes[closes.length - 1];

    expect(out.live.priceUsd).toBe(Number(stored.priceUsd.toPrecision(6)));
    expect(out.live.change24hPct).toBe(1.23);
    expect(out.live.fromAllTimeHighPct).toBeCloseTo((1.01 / 1.5 - 1) * 100, 1);
    expect(out.dailyCloses.latest).toEqual({ date: latest.date, closeUsd: Number(latest.priceUsd.toPrecision(6)) });
    const week = out.dailyCloses.returns.find((r: any) => r.days === 7);
    const weekAgo = closes[closes.length - 8];
    expect(week.fromDate).toBe(weekAgo.date);
    expect(week.returnPct).toBeCloseTo((latest.priceUsd / weekAgo.priceUsd - 1) * 100, 1);
    expect(out.dailyCloses.returns.map((r: any) => r.days)).toEqual([7, 30, 90, 365]);
    expect(out.dailyCloses.yearHigh.closeUsd).toBe(Number(Math.max(...closes.map(c => c.priceUsd)).toPrecision(6)));
    expect(out.onDate).toBeUndefined();
  });

  it("gives a past day's close, and says which dates are stored when it has none", async () => {
    const closes = snapshot.prices!.bitcoin.closes;
    const day = closes[100];
    expect(((await run('get_price', { coinId: 'bitcoin', date: day.date })) as any).onDate).toEqual({
      date: day.date,
      closeUsd: Number(day.priceUsd.toPrecision(6)),
    });
    await expect(run('get_price', { coinId: 'bitcoin', date: '2019-01-01' })).rejects.toThrow(
      `No daily close is stored for Bitcoin on 2019-01-01; stored closes run from ${closes[0].date} to ${closes[closes.length - 1].date}.`
    );
    await expect(run('get_price', { coinId: 'solana' })).rejects.toThrow(/No price is stored for Solana/);
    expect(() => tool('get_price').inputSchema.parse({ coinId: 'bitcoin', date: 'last Tuesday' })).toThrow();
  });

  it('ranks the market table and fills in names', async () => {
    const out = (await run('get_market_risk', { sortBy: 'volatility30d', order: 'highest', limit: 2 })) as any;
    expect(out.rows.map((r: any) => r.symbol)).toEqual(['SOL', 'ETH']);
    expect(out.rows[0].volatility30dPct).toBeGreaterThan(out.rows[1].volatility30dPct);
  });

  it('says what is missing when the nightly job has not covered a coin', async () => {
    await expect(run('get_signals', { coinId: 'bitcoin' })).rejects.toThrow(/No crossover backtest is stored for Bitcoin/);
    await expect(run('get_regime', { coinId: 'solana' })).rejects.toThrow(/No regime model is stored for Solana/);
  });

  it('summarizes the regime model and scenarios in percentages', async () => {
    const regime = (await run('get_regime', { coinId: 'bitcoin' })) as any;
    expect(regime.turbulentProbabilityPct).toBe(81);
    expect(regime.states[1]).toEqual({ name: 'turbulent', annualizedVolatilityPct: 71.8, expectedDays: 14.3, longRunSharePct: 30 });

    const scenario = (await run('get_scenario', { coinId: 'bitcoin', model: 'garchBootstrap' })) as any;
    expect(scenario.horizons[0].tailRisk[0]).toEqual({ confidencePct: 95, valueAtRiskPct: 12.1, expectedShortfallPct: 16.3 });
    expect(scenario.horizons[0].drawdownProbabilities[0]).toEqual({ drawdownOfPct: 20, probabilityPct: 8.7 });
    await expect(run('get_scenario', { coinId: 'bitcoin', model: 'normal' })).rejects.toThrow(/no normal model/);
  });

  it('returns one portfolio or all, holdings by weight with their share of risk', async () => {
    const one = (await run('get_portfolios', { strategy: 'minVarianceCapped' })) as any;
    expect(one.portfolios).toHaveLength(1);
    expect(one.portfolios[0].holdings).toEqual([
      { symbol: 'BTC', weightPct: 80, riskSharePct: 69 },
      { symbol: 'SOL', weightPct: 20, riskSharePct: 31 },
    ]);
    expect(one.portfolios[0].forecastVolatilityPct).toBe(36.1);
    const all = (await run('get_portfolios', { strategy: 'all' })) as any;
    expect(all.portfolios.map((p: any) => p.strategy)).toEqual(['minVarianceCapped', 'capWeight']);
  });

  it('rejects inputs outside the schema before any tool runs', () => {
    expect(() => tool('get_market_risk').inputSchema.parse({ sortBy: 'price', order: 'highest', limit: 5 })).toThrow();
    expect(() => tool('get_market_risk').inputSchema.parse({ sortBy: 'volatility30d', order: 'highest', limit: 500 })).toThrow();
  });
});
