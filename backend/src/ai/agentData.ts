import { coinGeckoService } from '../services/coinGeckoService';
import { getDailyPrices } from '../repositories/priceHistoryRepository';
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

export interface DailyClose {
  date: string;
  priceUsd: number;
}

// CoinGecko's live quote for a coin, with the daily closes stored nightly for the past year (oldest first)
export interface CoinPrice {
  quotedAt: string;
  priceUsd: number;
  change24hPct: number | null;
  high24hUsd: number | null;
  low24hUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  allTimeHighUsd: number | null;
  allTimeHighDate: string | null;
  closes: DailyClose[];
}

// A year of returns needs the close a year before the latest one
const CLOSE_HISTORY_DAYS = 366;

// What the tools read. The live implementation goes through the same services as the GraphQL resolvers; tests and
// the eval harness pass fixtures instead.
export interface AgentData {
  coins(): Promise<CoinRef[]>;
  price(coinId: string): Promise<CoinPrice | null>;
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
  async price(coinId) {
    const from = new Date(Date.now() - CLOSE_HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);
    const [markets, closes] = await Promise.all([coinGeckoService.getMarketData(), getDailyPrices(coinId, from)]);
    const m = markets.find(x => x.id === coinId);
    if (!m) return null;
    return {
      quotedAt: m.last_updated,
      priceUsd: m.current_price,
      change24hPct: m.price_change_percentage_24h ?? null,
      high24hUsd: m.high_24h ?? null,
      low24hUsd: m.low_24h ?? null,
      marketCapUsd: m.market_cap ?? null,
      volume24hUsd: m.total_volume ?? null,
      allTimeHighUsd: m.ath ?? null,
      allTimeHighDate: m.ath_date ? m.ath_date.slice(0, 10) : null,
      closes: closes.map(c => ({ date: c.date, priceUsd: c.price })),
    };
  },
  riskSummary: getRiskSummary,
  marketRisk: getMarketRisk,
  regimeModel: getRegimeModel,
  scenario: getScenario,
  signals: getSignals,
  portfolios: getPortfolios,
};
