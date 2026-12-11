import { coinGeckoService } from '../services/coinGeckoService';
import { getMarketRisk, getRegimeModel, getRiskSummary, MarketRisk, RegimeModel, RiskSummary } from '../services/riskService';
import { getPortfolios, PortfolioSnapshot } from '../services/portfolioService';
import { getScenario, Scenario } from '../services/scenarioService';
import { getSignals, SignalSummary } from '../services/signalService';

export interface CoinRef {
  coinId: string;
  symbol: string;
  name: string;
  rank: number | null;
}

// What the tools read. The live implementation goes through the same services as the GraphQL resolvers; tests and
// the eval harness pass fixtures instead.
export interface AgentData {
  coins(): Promise<CoinRef[]>;
  riskSummary(coinId: string): Promise<RiskSummary | null>;
  marketRisk(): Promise<MarketRisk | null>;
  regimeModel(coinId: string): Promise<RegimeModel | null>;
  scenario(coinId: string): Promise<Scenario | null>;
  signals(coinId: string): Promise<SignalSummary | null>;
  portfolios(): Promise<PortfolioSnapshot | null>;
}

export const liveData: AgentData = {
  async coins() {
    const markets = await coinGeckoService.getMarketData();
    return markets.map(m => ({
      coinId: m.id,
      symbol: m.symbol.toUpperCase(),
      name: m.name,
      rank: m.market_cap_rank ?? null,
    }));
  },
  riskSummary: getRiskSummary,
  marketRisk: getMarketRisk,
  regimeModel: getRegimeModel,
  scenario: getScenario,
  signals: getSignals,
  portfolios: getPortfolios,
};
