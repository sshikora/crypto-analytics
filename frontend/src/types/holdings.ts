export interface Holding {
  coinId: string;
  quantity: number;
}

export interface SavedHoldings {
  holdings: Holding[];
  updatedAt: string | null;
}

export interface HoldingRisk {
  coinId: string;
  quantity: number;
  price: number;
  value: number;
  weight: number;
  filledDays: number;
  annualizedVolatility: number | null;
  riskShare: number | null;
}

export interface HoldingsVolatility {
  windowDays: number;
  annualizedVolatility: number;
  diversificationRatio: number | null;
  averageCorrelation: number | null;
  shrinkage: number;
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
  backtest: {
    days: number;
    exceptions: number;
    expectedExceptions: number;
    kupiecPValue: number;
    christoffersenPValue: number;
    conditionalCoveragePValue: number;
    passes: boolean;
  };
  bitcoinValueAtRisk: number;
  bitcoinValueAtRiskUsd: number;
}

export interface HoldingsRisk {
  asOf: string;
  value: number;
  observations: number;
  effectiveHoldings: number;
  holdings: HoldingRisk[];
  volatility: HoldingsVolatility | null;
  valueAtRisk: HoldingsValueAtRisk | null;
}

// A coin the nightly models cover, which is what a holding can be
export interface CoveredCoin {
  coinId: string;
  symbol: string;
  name: string;
  price: number | null;
}
