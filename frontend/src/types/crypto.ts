export interface Cryptocurrency {
  id: number;
  symbol: string;
  name: string;
  coinGeckoId: string;
  imageUrl?: string;
  currentPrice?: number;
  marketCap?: number;
  volume24h?: number;
  priceChange24h?: number;
  priceChangePercentage24h?: number;
  high24h?: number;
  low24h?: number;
  athPrice?: number;
  athDate?: string;
  atlPrice?: number;
  atlDate?: string;
  circulatingSupply?: number;
  totalSupply?: number;
  maxSupply?: number;
}

export interface PricePoint {
  timestamp: string;
  price: number;
  volume24h?: number;
  marketCap?: number;
}

export interface PriceHistory {
  cryptoId: number;
  symbol: string;
  name: string;
  data: PricePoint[];
}

export interface MarketStats {
  high24h?: number;
  low24h?: number;
  athPrice?: number;
  athDate?: string;
  atlPrice?: number;
  atlDate?: string;
  circulatingSupply?: number;
  totalSupply?: number;
  maxSupply?: number;
}

export enum TimeRange {
  DAY = 'DAY',
  WEEK = 'WEEK',
  MONTH = 'MONTH',
  YEAR = 'YEAR',
  ALL = 'ALL',
}

export interface RiskSummary {
  coinId: string;
  asOf: string | null;
  observations: number;
  missingDays: number;
  realizedVolatility: { windowDays: number; annualizedVolatility: number | null }[];
  ewmaVolatility: number | null;
  returnDistribution: { skewness: number; excessKurtosis: number } | null;
  volatilityForecast: {
    model: string;
    coefficients: { intercept: number; daily: number; weekly: number; monthly: number };
    rSquared: number;
    observations: number;
    horizons: { days: number; annualizedVolatility: number }[];
  } | null;
  valueAtRisk: ValueAtRiskSummary | null;
  garch: GarchSummary | null;
  performance: PerformanceSummary | null;
  regime: Regime | null;
}

export interface Regime {
  trend: 'up' | 'down';
  movingAverage: number;
  priceToMovingAverage: number;
  volatilityPercentile: number;
  volatilityLevel: 'low' | 'normal' | 'high';
}

export interface RegimeState {
  name: string;
  dailyMean: number;
  annualizedVolatility: number;
  stayProbability: number;
  expectedDays: number;
  longRunShare: number;
}

export interface RegimeModel {
  coinId: string;
  asOf: string;
  observations: number;
  logLikelihood: number;
  aic: number;
  bic: number;
  oneStateBic: number;
  supported: boolean;
  states: RegimeState[];
  turbulentProbability: number;
  nextDayTurbulentProbability: number;
  history: { dates: string[]; filtered: number[]; smoothed: number[] };
}

export type ScenarioModelName = 'garchBootstrap' | 'studentT' | 'normal';

export interface ScenarioHorizon {
  days: number;
  mean: number;
  standardError: number;
  tailRisk: { confidence: number; valueAtRisk: number; expectedShortfall: number }[];
  drawdownProbabilities: { threshold: number; probability: number }[];
  distribution: { lower: number; upper: number; probability: number }[];
}

export interface ScenarioModel {
  model: ScenarioModelName;
  startingVolatility: number | null;
  fan: { day: number; quantiles: number[] }[];
  horizons: ScenarioHorizon[];
}

export interface Scenario {
  coinId: string;
  asOf: string;
  startPrice: number;
  observations: number;
  paths: number;
  quantiles: number[];
  models: ScenarioModel[];
}

export interface CrossoverVariant {
  short: number;
  long: number;
  position: number;
  since: string | null;
  sharpe: number;
  totalReturn: number;
  trades: number;
  timeInMarket: number;
}

export interface PerformanceLine {
  sharpe: number;
  totalReturn: number;
  maxDrawdown: number;
}

export interface SignalSummary {
  coinId: string;
  asOf: string;
  cost: number;
  evaluatedFrom: string;
  observations: number;
  variants: CrossoverVariant[];
  impliedTrials: number;
  best: { short: number; long: number; sharpe: number; probabilisticSharpe: number; deflatedSharpe: number };
  holding: PerformanceLine;
  walkForward: {
    from: string;
    days: number;
    strategy: PerformanceLine;
    holding: PerformanceLine;
    timeInMarket: number;
    trades: number;
    closedTrades: number;
    winRate: number | null;
    openTrade: { since: string; return: number } | null;
    folds: { from: string; short: number; long: number }[];
    equity: { date: string; strategy: number; holding: number }[];
  };
  timingPValue: number;
  shuffles: number;
}

export interface MarketRiskRow {
  coinId: string;
  asOf: string;
  volatility30d: number | null;
  currentDrawdown: number | null;
  valueAtRisk95: number | null;
  regime: Regime | null;
  lastDayReturn?: number | null;
  lastDayValueAtRisk95?: number | null;
}

export type MarketEventKind = 'varBreach' | 'trendDown' | 'trendUp' | 'volatilityHigh' | 'volatilityEased';

export interface MarketEvent {
  coinId: string;
  kind: MarketEventKind;
}

export interface PerformanceSummary {
  annualizedReturn: number;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  calmarRatio: number | null;
  drawdown: {
    maxDrawdown: number;
    peakDate: string;
    troughDate: string;
    recoveryDate: string | null;
    currentDrawdown: number;
    longestDrawdownDays: number;
  };
  worstDays: { date: string; return: number }[];
  worstWeek: { startDate: string; endDate: string; return: number };
  betaToBitcoin: { windowDays: number; observations: number; beta: number; correlation: number }[] | null;
}

export interface TestResult {
  statistic: number;
  pValue: number;
}

export interface GarchSummary {
  omega: number;
  alpha: number;
  beta: number;
  persistence: number;
  logLikelihood: number;
  aic: number;
  bic: number;
  observations: number;
  halfLifeDays: number;
  currentVolatility: number;
  longRunVolatility: number;
  conditionalVolatility: { date: string; annualizedVolatility: number }[];
  forecast: { days: number; annualizedVolatility: number }[];
  ljungBoxResiduals: TestResult;
  ljungBoxSquaredResiduals: TestResult;
  standardizedExcessKurtosis: number;
  normalQq: { theoretical: number; sample: number }[];
}

export type VarMethod = 'historical' | 'normal' | 'studentT' | 'filteredHistorical';

export interface VarMethodResult {
  method: VarMethod;
  valueAtRisk: number;
  expectedShortfall: number;
  backtest: {
    days: number;
    exceptions: number;
    expectedExceptions: number;
    kupiecPValue: number;
    christoffersenPValue: number;
    conditionalCoveragePValue: number;
    passes: boolean;
  };
}

export interface ValueAtRiskSummary {
  windowDays: number;
  studentTDegreesOfFreedom: number;
  levels: { confidence: number; methods: VarMethodResult[] }[];
}

export type PortfolioStrategy = 'capWeight' | 'minVarianceCapped' | 'riskParity' | 'maxSharpe';

export interface PortfolioCoin {
  coinId: string;
  symbol: string;
  name: string;
  marketCap: number;
  annualizedVolatility: number;
  windowReturn: number;
}

export interface PortfolioHolding {
  coinId: string;
  weight: number;
  riskShare: number;
}

export interface Portfolio {
  strategy: PortfolioStrategy;
  holdings: PortfolioHolding[];
  forecastVolatility: number;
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
