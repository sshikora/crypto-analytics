import { AgentData, CoinPrice, CoinRef } from './agentData';
import { MarketRisk, RegimeModel, RiskSummary } from '../services/riskService';
import { PortfolioSnapshot } from '../services/portfolioService';
import { Scenario } from '../services/scenarioService';
import { SignalSummary } from '../services/signalService';

// A frozen copy of everything the tools can read, so tests and evals give the same answer every run
export interface AgentSnapshot {
  coins: CoinRef[];
  // Absent from snapshots frozen before the price tool
  prices?: Record<string, CoinPrice>;
  riskSummaries: Record<string, RiskSummary>;
  marketRisk: MarketRisk | null;
  regimeModels: Record<string, RegimeModel>;
  scenarios: Record<string, Scenario>;
  signals: Record<string, SignalSummary>;
  portfolios: PortfolioSnapshot | null;
}

export function fixtureData(snapshot: AgentSnapshot): AgentData {
  return {
    coins: async () => snapshot.coins,
    price: async coinId => snapshot.prices?.[coinId] ?? null,
    riskSummary: async coinId => snapshot.riskSummaries[coinId] ?? null,
    marketRisk: async () => snapshot.marketRisk,
    regimeModel: async coinId => snapshot.regimeModels[coinId] ?? null,
    scenario: async coinId => snapshot.scenarios[coinId] ?? null,
    signals: async coinId => snapshot.signals[coinId] ?? null,
    portfolios: async () => snapshot.portfolios,
  };
}
