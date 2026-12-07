import { coinGeckoService } from '../services/coinGeckoService';
import { computeRiskSummary, loadBenchmarkPrices, MarketRiskRow, marketRiskRow, RISK_SUMMARY_VERSION } from '../services/riskService';
import { computePortfolios, PORTFOLIO_VERSION } from '../services/portfolioService';
import { computeScenario, SCENARIO_VERSION } from '../services/scenarioService';
import { computeSignals, SIGNALS_VERSION } from '../services/signalService';
import { saveMarketSnapshot, savePortfolios, saveRiskSummary, saveScenario, saveSignals } from '../repositories/coinMetricsRepository';
import { withRetry } from './retry';

export interface MetricsOptions {
  universeSize?: number;
  retryDelaysMs?: number[];
  now?: Date;
}

export interface MetricsSummary {
  coins: number;
  written: number;
  // Coins with no stored prices yet, such as one that entered the top 100 today
  skipped: string[];
  failed: string[];
  portfolios: 'written' | 'skipped' | 'failed';
}

// Computes and stores the risk summary, Monte Carlo scenario and signal backtests for the same top-100 universe the
// price ingest covers, then the portfolios of its largest coins
export async function computeMetrics(options: MetricsOptions = {}): Promise<MetricsSummary> {
  const { universeSize = 100, retryDelaysMs = [30_000, 60_000], now = new Date() } = options;

  const universe = (await withRetry(() => coinGeckoService.getMarketData(), retryDelaysMs)).slice(0, universeSize);

  const summary: MetricsSummary = { coins: universe.length, written: 0, skipped: [], failed: [], portfolios: 'skipped' };
  const computedAt = now.toISOString();
  const benchmark = await loadBenchmarkPrices(now.getTime());
  const marketRows: MarketRiskRow[] = [];

  for (const coin of universe) {
    try {
      const riskSummary = await computeRiskSummary(coin.id, now.getTime(), benchmark);
      if (riskSummary.asOf === null) {
        summary.skipped.push(coin.id);
        continue;
      }
      await saveRiskSummary(riskSummary.asOf, riskSummary, RISK_SUMMARY_VERSION, computedAt);
      marketRows.push(marketRiskRow(riskSummary.asOf, riskSummary));
      // Null when the coin has too little history to fit the models; the Scenario tab then says so
      const scenario = await computeScenario(coin.id, now.getTime());
      if (scenario) await saveScenario(scenario, SCENARIO_VERSION, computedAt);
      // Null below 250 closes, too few for a training window and a test
      const signals = await computeSignals(coin.id, now.getTime());
      if (signals) await saveSignals(signals, SIGNALS_VERSION, computedAt);
      summary.written++;
    } catch (error: any) {
      console.error(`[compute-metrics] ${coin.id} failed: ${error?.message ?? error}`);
      summary.failed.push(coin.id);
    }
  }

  // The Markets table reads every coin from this one row
  await saveMarketSnapshot(computedAt.slice(0, 10), marketRows, RISK_SUMMARY_VERSION, computedAt);

  // A failure here leaves the previous night's portfolios in place and doesn't fail the coins' metrics
  try {
    const portfolios = await computePortfolios(universe, now.getTime());
    if (portfolios) {
      await savePortfolios(portfolios, PORTFOLIO_VERSION, computedAt);
      summary.portfolios = 'written';
    }
  } catch (error: any) {
    console.error(`[compute-metrics] portfolios failed: ${error?.message ?? error}`);
    summary.portfolios = 'failed';
  }
  return summary;
}
