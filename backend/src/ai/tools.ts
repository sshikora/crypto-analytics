import { z } from 'zod';
import { AgentData, CoinPrice, CoinRef, DailyClose } from './agentData';
import { MarketRiskRow, RegimeModel, RiskSummary } from '../services/riskService';
import { PortfolioSnapshot, PortfolioStrategy } from '../services/portfolioService';
import { Scenario, ScenarioModelName } from '../services/scenarioService';
import { SignalSummary } from '../services/signalService';

// Each tool returns a compact projection rather than the stored object: the full risk summary carries a year of
// daily volatilities and Q-Q points, which would cost tokens and bury the figures a question needs. Every number is a
// percentage rounded to two places and named with a Pct suffix, because the stored objects mix fractions with
// percentages and an agent that confuses the two is off by a factor of 100.

const round = (x: number, digits = 2) => Number(x.toFixed(digits));
const pct = (fraction: number) => round(fraction * 100);
const pctOrNull = (fraction: number | null | undefined) => (fraction == null ? null : pct(fraction));
const alreadyPct = (percent: number | null | undefined) => (percent == null ? null : round(percent));
// Prices run from six figures to a few millionths of a dollar, so they keep six significant digits, not two decimals
const usd = (x: number | null | undefined) => (x == null ? null : Number(x.toPrecision(6)));

export interface AgentTool<S extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string;
  inputSchema: S;
  run(input: z.infer<S>, data: AgentData): Promise<unknown>;
}

const coinIdInput = z.object({
  coinId: z.string().describe('CoinGecko id from find_coin, e.g. "bitcoin" or "solana"'),
});

// Unknown ids are refused here rather than passed on, so a guessed id fails loudly instead of returning an empty
// summary computed from no prices
async function knownCoin(data: AgentData, coinId: string): Promise<CoinRef> {
  const coin = (await data.coins()).find(c => c.coinId === coinId);
  if (!coin) throw new Error(`Unknown coinId "${coinId}". Look it up with find_coin first.`);
  return coin;
}

function noData(what: string, coin: CoinRef): never {
  throw new Error(`No ${what} is stored for ${coin.name} (${coin.symbol}) yet; the nightly job may not have covered it.`);
}

export function summarizeRiskForAgent(coin: CoinRef, s: RiskSummary) {
  return {
    coin,
    asOf: s.asOf,
    observations: s.observations,
    realizedVolatility: s.realizedVolatility.map(v => ({
      windowDays: v.windowDays,
      annualizedPct: alreadyPct(v.annualizedVolatility),
    })),
    ewmaVolatilityPct: alreadyPct(s.ewmaVolatility),
    volatilityForecast: s.volatilityForecast && {
      model: s.volatilityForecast.model,
      horizons: s.volatilityForecast.horizons.map(h => ({ days: h.days, annualizedPct: round(h.annualizedVolatility) })),
    },
    garch: s.garch && {
      currentVolatilityPct: round(s.garch.currentVolatility),
      longRunVolatilityPct: round(s.garch.longRunVolatility),
      persistence: round(s.garch.persistence, 4),
      halfLifeDays: round(s.garch.halfLifeDays, 1),
    },
    oneDayValueAtRisk: s.valueAtRisk && {
      windowDays: s.valueAtRisk.windowDays,
      note: 'Losses as a percentage of the position over one day; backtest counts days the loss exceeded VaR',
      levels: s.valueAtRisk.levels.map(level => ({
        confidencePct: pct(level.confidence),
        methods: level.methods.map(m => ({
          method: m.method,
          valueAtRiskPct: pct(m.valueAtRisk),
          expectedShortfallPct: pct(m.expectedShortfall),
          backtest: {
            days: m.backtest.days,
            exceptions: m.backtest.exceptions,
            expectedExceptions: round(m.backtest.expectedExceptions, 1),
            passes: m.backtest.passes,
          },
        })),
      })),
    },
    returnDistribution: s.returnDistribution && {
      skewness: round(s.returnDistribution.skewness),
      excessKurtosis: round(s.returnDistribution.excessKurtosis),
    },
    performance: s.performance && {
      annualizedReturnPct: pct(s.performance.annualizedReturn),
      sharpeRatio: s.performance.sharpeRatio == null ? null : round(s.performance.sharpeRatio),
      sortinoRatio: s.performance.sortinoRatio == null ? null : round(s.performance.sortinoRatio),
      maxDrawdownPct: pct(s.performance.drawdown.maxDrawdown),
      maxDrawdownPeak: s.performance.drawdown.peakDate,
      maxDrawdownTrough: s.performance.drawdown.troughDate,
      currentDrawdownPct: pct(s.performance.drawdown.currentDrawdown),
      worstDay: s.performance.worstDays[0] && {
        date: s.performance.worstDays[0].date,
        returnPct: pct(s.performance.worstDays[0].return),
      },
      betaToBitcoin: s.performance.betaToBitcoin?.map(b => ({
        windowDays: b.windowDays,
        beta: round(b.beta),
        correlation: round(b.correlation),
      })),
    },
    trendBadge: s.regime && {
      note:
        "The site's badge. trend compares the price with its 200-day moving average; vol30dPercentilePct is the share " +
        "of the past year's 30-day windows whose volatility was at or below the current 30-day volatility.",
      trend: s.regime.trend,
      priceToMovingAveragePct: pct(s.regime.priceToMovingAverage),
      volatilityLevel: s.regime.volatilityLevel,
      vol30dPercentilePct: pct(s.regime.volatilityPercentile),
    },
  };
}

export function summarizeRegimeForAgent(coin: CoinRef, m: RegimeModel) {
  return {
    coin,
    asOf: m.asOf,
    model: 'Two-state hidden Markov model on daily returns, fitted nightly',
    supportedOverOneState: m.supported,
    turbulentProbabilityPct: pct(m.turbulentProbability),
    nextDayTurbulentProbabilityPct: pct(m.nextDayTurbulentProbability),
    states: m.states.map(s => ({
      name: s.name,
      annualizedVolatilityPct: pct(s.annualizedVolatility),
      expectedDays: round(s.expectedDays, 1),
      longRunSharePct: pct(s.longRunShare),
    })),
  };
}

export function summarizeScenarioForAgent(coin: CoinRef, s: Scenario, model: ScenarioModelName) {
  const chosen = s.models.find(m => m.model === model);
  if (!chosen) throw new Error(`The scenario for ${coin.name} has no ${model} model.`);
  return {
    coin,
    asOf: s.asOf,
    model,
    paths: s.paths,
    note: 'Simulated returns over each horizon; tail losses are positive percentages of the position',
    horizons: chosen.horizons.map(h => ({
      days: h.days,
      meanReturnPct: pct(h.mean),
      tailRisk: h.tailRisk.map(t => ({
        confidencePct: pct(t.confidence),
        valueAtRiskPct: pct(t.valueAtRisk),
        expectedShortfallPct: pct(t.expectedShortfall),
      })),
      drawdownProbabilities: h.drawdownProbabilities.map(d => ({
        drawdownOfPct: pct(d.threshold),
        probabilityPct: pct(d.probability),
      })),
    })),
  };
}

export function summarizeSignalsForAgent(coin: CoinRef, s: SignalSummary) {
  const line = (l: { sharpe: number; totalReturn: number; maxDrawdown: number }) => ({
    sharpe: round(l.sharpe),
    totalReturnPct: pct(l.totalReturn),
    maxDrawdownPct: pct(l.maxDrawdown),
  });
  return {
    coin,
    asOf: s.asOf,
    note:
      'Moving-average crossover backtest. On the site these are trend descriptions, not trading signals: a ' +
      'study of 70 coins found no evidence of timing skill. Treat timingPValue above 0.05 as no evidence of skill.',
    strategiesTried: s.variants.length,
    best: {
      shortDays: s.best.short,
      longDays: s.best.long,
      sharpe: round(s.best.sharpe),
      deflatedSharpePct: pct(s.best.deflatedSharpe),
    },
    walkForward: {
      from: s.walkForward.from,
      strategy: line(s.walkForward.strategy),
      holding: line(s.walkForward.holding),
      trades: s.walkForward.trades,
    },
    timingPValue: round(s.timingPValue, 3),
    currentStates: s.variants.map(v => ({
      shortDays: v.short,
      longDays: v.long,
      shortAboveLong: v.position === 1,
      since: v.since,
    })),
  };
}

const STRATEGIES = ['capWeight', 'minVarianceCapped', 'riskParity', 'maxSharpe'] as const;

export function summarizePortfoliosForAgent(p: PortfolioSnapshot, strategy: PortfolioStrategy | 'all') {
  const coins = new Map(p.coins.map(c => [c.coinId, c]));
  return {
    asOf: p.asOf,
    windowStart: p.windowStart,
    observations: p.observations,
    maxWeightPct: pct(p.maxWeight),
    shrinkagePct: pct(p.shrinkage),
    averageCorrelation: round(p.averageCorrelation),
    note:
      'Long-only portfolios of the largest coins rebuilt nightly from 90 days of returns. forecastVolatilityPct is ' +
      "annualized; windowReturnPct is the return over the 90-day window. riskSharePct is each coin's share of " +
      'portfolio variance. maxSharpe uses hindsight returns and is not a recommendation.',
    portfolios: p.portfolios
      .filter(x => strategy === 'all' || x.strategy === strategy)
      .map(x => ({
        strategy: x.strategy,
        forecastVolatilityPct: pct(x.forecastVolatility),
        windowReturnPct: pct(x.windowReturn),
        effectiveHoldings: round(x.effectiveHoldings, 1),
        holdings: [...x.holdings]
          .sort((a, b) => b.weight - a.weight)
          .map(h => ({
            symbol: coins.get(h.coinId)?.symbol ?? h.coinId,
            weightPct: pct(h.weight),
            riskSharePct: pct(h.riskShare),
          })),
      })),
  };
}

const RETURN_WINDOWS = [7, 30, 90, 365];

function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);
}

export function summarizePriceForAgent(coin: CoinRef, p: CoinPrice, date?: string) {
  const byDate = new Map(p.closes.map(c => [c.date, c.priceUsd]));
  const last: DailyClose | undefined = p.closes.at(-1);
  let onDate: { date: string; closeUsd: number | null } | undefined;
  if (date) {
    if (!byDate.has(date)) {
      const range = p.closes.length ? `from ${p.closes[0].date} to ${last!.date}` : 'none yet';
      throw new Error(`No daily close is stored for ${coin.name} on ${date}; stored closes run ${range}.`);
    }
    onDate = { date, closeUsd: usd(byDate.get(date)) };
  }
  const high = p.closes.reduce<DailyClose | undefined>((h, c) => (!h || c.priceUsd > h.priceUsd ? c : h), undefined);
  const low = p.closes.reduce<DailyClose | undefined>((l, c) => (!l || c.priceUsd < l.priceUsd ? c : l), undefined);

  return {
    coin,
    live: {
      note:
        "CoinGecko's current quote, refreshed every few minutes; change24hPct is the move over the last 24 hours. " +
        'CoinGecko updates high24hUsd and low24hUsd separately from priceUsd, so the price can sit slightly outside that range; that is a timing gap in the data, not a market move.',
      quotedAt: p.quotedAt,
      priceUsd: usd(p.priceUsd),
      change24hPct: alreadyPct(p.change24hPct),
      high24hUsd: usd(p.high24hUsd),
      low24hUsd: usd(p.low24hUsd),
      marketCapUsd: usd(p.marketCapUsd),
      volume24hUsd: usd(p.volume24hUsd),
      allTimeHighUsd: usd(p.allTimeHighUsd),
      allTimeHighDate: p.allTimeHighDate,
      fromAllTimeHighPct: p.allTimeHighUsd ? pct(p.priceUsd / p.allTimeHighUsd - 1) : null,
    },
    dailyCloses: last && {
      note:
        'Closes at 00:00 UTC, stored nightly for the past year. Returns run from the close the given number of days ' +
        "before the latest close to the latest close. The year's high and low are of these closes, not of intraday prices.",
      latest: { date: last.date, closeUsd: usd(last.priceUsd) },
      returns: RETURN_WINDOWS.flatMap(days => {
        const fromDate = daysBefore(last.date, days);
        const from = byDate.get(fromDate);
        return from ? [{ days, fromDate, fromCloseUsd: usd(from), returnPct: pct(last.priceUsd / from - 1) }] : [];
      }),
      yearHigh: { date: high!.date, closeUsd: usd(high!.priceUsd) },
      yearLow: { date: low!.date, closeUsd: usd(low!.priceUsd) },
    },
    ...(onDate && { onDate }),
  };
}

const MARKET_SORTS = ['volatility30d', 'valueAtRisk95', 'currentDrawdown'] as const;

export function rankMarketRisk(
  rows: MarketRiskRow[],
  coins: CoinRef[],
  sortBy: (typeof MARKET_SORTS)[number],
  order: 'highest' | 'lowest',
  limit: number
) {
  const byId = new Map(coins.map(c => [c.coinId, c]));
  const value = (r: MarketRiskRow) => r[sortBy];
  return rows
    .filter(r => value(r) != null)
    .sort((a, b) => (order === 'highest' ? 1 : -1) * ((value(b) as number) - (value(a) as number)))
    .slice(0, limit)
    .map(r => ({
      coinId: r.coinId,
      symbol: byId.get(r.coinId)?.symbol ?? null,
      name: byId.get(r.coinId)?.name ?? null,
      volatility30dPct: alreadyPct(r.volatility30d),
      valueAtRisk95Pct: pctOrNull(r.valueAtRisk95),
      currentDrawdownPct: pctOrNull(r.currentDrawdown),
      trend: r.regime?.trend ?? null,
      volatilityLevel: r.regime?.volatilityLevel ?? null,
    }));
}

const findCoin: AgentTool = {
  name: 'find_coin',
  description:
    'Look up a coin by ticker, name or CoinGecko id among the 100 largest by market cap. Returns up to five ' +
    'matches with their coinId. Call this before any tool that takes a coinId. An empty list means the coin is not ' +
    'covered.',
  inputSchema: z.object({ query: z.string().min(1).describe('Ticker, name or id, e.g. "SOL", "solana", "Solana"') }),
  async run({ query }, data) {
    const q = String(query).trim().toLowerCase();
    const coins = await data.coins();
    const exact = coins.filter(c => c.symbol.toLowerCase() === q || c.coinId === q || c.name.toLowerCase() === q);
    const partial = coins.filter(c => !exact.includes(c) && c.name.toLowerCase().includes(q));
    return { matches: [...exact, ...partial].slice(0, 5) };
  },
};

const priceInput = coinIdInput.extend({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("A past date, YYYY-MM-DD, to include that day's close; omit it for the latest figures"),
});

const getPrice: AgentTool<typeof priceInput> = {
  name: 'get_price',
  description:
    "One coin's live price from CoinGecko with its 24-hour change, market cap, volume and all-time high, and its " +
    'daily closes over the past year: returns over 7, 30, 90 and 365 days, the high and low close, and the close on a ' +
    'given date.',
  inputSchema: priceInput,
  async run({ coinId, date }, data) {
    const coin = await knownCoin(data, coinId);
    const price = await data.price(coinId);
    if (!price) noData('price', coin);
    return summarizePriceForAgent(coin, price, date);
  },
};

const getRiskSummary: AgentTool<typeof coinIdInput> = {
  name: 'get_risk_summary',
  description:
    "One coin's risk figures from the last year of daily closes: realized and forecast volatility, a GARCH fit, " +
    'one-day Value at Risk and expected shortfall at 95% and 99% by four methods with backtests, return ' +
    "distribution, performance and drawdowns, beta to Bitcoin, and the site's trend badge.",
  inputSchema: coinIdInput,
  async run({ coinId }, data) {
    const coin = await knownCoin(data, coinId);
    const summary = await data.riskSummary(coinId);
    if (!summary || summary.observations === 0) noData('price history', coin);
    return summarizeRiskForAgent(coin, summary);
  },
};

const marketInput = z.object({
  sortBy: z.enum(MARKET_SORTS).describe('volatility30d, valueAtRisk95 (one-day, 95%) or currentDrawdown'),
  order: z.enum(['highest', 'lowest']).describe('highest first or lowest first; for drawdowns, lowest is the deepest'),
  limit: z.number().int().min(1).max(100).describe('How many coins to return'),
});

const getMarketRisk: AgentTool<typeof marketInput> = {
  name: 'get_market_risk',
  description:
    'Rank the largest coins by 30-day volatility, one-day 95% Value at Risk or current drawdown from their peak. ' +
    'Use it to compare many coins or find the riskiest; use get_risk_summary for detail on one coin.',
  inputSchema: marketInput,
  async run({ sortBy, order, limit }, data) {
    const [market, coins] = await Promise.all([data.marketRisk(), data.coins()]);
    if (!market) throw new Error('The market risk table has not been computed yet.');
    return {
      computedAt: market.computedAt,
      note: 'volatility30dPct is annualized; valueAtRisk95Pct is the one-day loss at 95%; currentDrawdownPct is the fall from the peak',
      rows: rankMarketRisk(market.rows, coins, sortBy, order, limit),
    };
  },
};

const getRegime: AgentTool<typeof coinIdInput> = {
  name: 'get_regime',
  description:
    "One coin's hidden Markov regime model: the chance it is in its turbulent state today and tomorrow, and each " +
    "state's volatility and typical length. supportedOverOneState is false when two states fit no better than one.",
  inputSchema: coinIdInput,
  async run({ coinId }, data) {
    const coin = await knownCoin(data, coinId);
    const model = await data.regimeModel(coinId);
    if (!model) noData('regime model', coin);
    return summarizeRegimeForAgent(coin, model);
  },
};

const scenarioInput = coinIdInput.extend({
  model: z
    .enum(['garchBootstrap', 'studentT', 'normal'])
    .describe('garchBootstrap is the default on the site; the others are for comparison'),
});

const getScenario: AgentTool<typeof scenarioInput> = {
  name: 'get_scenario',
  description:
    "Monte Carlo scenarios for one coin over the next days: mean return, Value at Risk and expected shortfall, and " +
    'the probability of drawdowns of given sizes at each horizon, from 10,000 simulated paths.',
  inputSchema: scenarioInput,
  async run({ coinId, model }, data) {
    const coin = await knownCoin(data, coinId);
    const scenario = await data.scenario(coinId);
    if (!scenario) noData('scenario', coin);
    return summarizeScenarioForAgent(coin, scenario, model);
  },
};

const getSignals: AgentTool<typeof coinIdInput> = {
  name: 'get_signals',
  description:
    "One coin's moving-average crossover backtest: the best of the strategies tried, its deflated Sharpe ratio, a " +
    'walk-forward test against holding, and a permutation p-value for timing skill.',
  inputSchema: coinIdInput,
  async run({ coinId }, data) {
    const coin = await knownCoin(data, coinId);
    const signals = await data.signals(coinId);
    if (!signals) noData('crossover backtest', coin);
    return summarizeSignalsForAgent(coin, signals);
  },
};

const portfolioInput = z.object({
  strategy: z
    .enum([...STRATEGIES, 'all'])
    .describe('capWeight, minVarianceCapped (20% cap, the default), riskParity, maxSharpe (hindsight), or all'),
});

const getPortfolios: AgentTool<typeof portfolioInput> = {
  name: 'get_portfolios',
  description:
    "The site's nightly portfolios of the largest coins: each strategy's forecast volatility, return over the window, " +
    "effective number of coins, and each holding's weight and share of the risk.",
  inputSchema: portfolioInput,
  async run({ strategy }, data) {
    const snapshot = await data.portfolios();
    if (!snapshot) throw new Error('No portfolio snapshot has been computed yet.');
    return summarizePortfoliosForAgent(snapshot, strategy);
  },
};

export const AGENT_TOOLS: AgentTool[] = [
  findCoin,
  getPrice,
  getRiskSummary,
  getMarketRisk,
  getRegime,
  getScenario,
  getSignals,
  getPortfolios,
] as AgentTool[];
