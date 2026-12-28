import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computeMetrics } from './computeMetrics';
import { coinGeckoService } from '../services/coinGeckoService';
import { computeRiskSummary, loadBenchmarkPrices, RISK_SUMMARY_VERSION, RiskSummary } from '../services/riskService';
import { saveMarketSnapshot, savePortfolios, saveRiskSummary, saveScenario, saveSignals } from '../repositories/coinMetricsRepository';
import { computePortfolios, PortfolioSnapshot, PORTFOLIO_VERSION } from '../services/portfolioService';
import { computeScenario, Scenario, SCENARIO_VERSION } from '../services/scenarioService';
import { computeSignals, SignalSummary, SIGNALS_VERSION } from '../services/signalService';

vi.mock('../services/coinGeckoService', () => ({ coinGeckoService: { getMarketData: vi.fn() } }));
vi.mock('../services/riskService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/riskService')>()),
  computeRiskSummary: vi.fn(),
  loadBenchmarkPrices: vi.fn(),
}));
vi.mock('../services/scenarioService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/scenarioService')>()),
  computeScenario: vi.fn(),
}));
vi.mock('../services/signalService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/signalService')>()),
  computeSignals: vi.fn(),
}));
vi.mock('../services/portfolioService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/portfolioService')>()),
  computePortfolios: vi.fn(),
}));
vi.mock('../repositories/coinMetricsRepository', () => ({
  savePortfolios: vi.fn(),
  saveRiskSummary: vi.fn(),
  saveMarketSnapshot: vi.fn(),
  saveScenario: vi.fn(),
  saveSignals: vi.fn(),
}));

const now = new Date('2026-10-26T01:00:00Z');
const benchmark = [{ date: '2026-10-26', timestamp: 0, price: 80000 }];
const portfolios = { asOf: '2026-10-25' } as PortfolioSnapshot;

function summaryFor(coinId: string, asOf: string | null): RiskSummary {
  return {
    coinId,
    asOf,
    observations: asOf ? 366 : 0,
    realizedVolatility: [{ windowDays: 30, annualizedVolatility: 25 }],
    valueAtRisk: null,
    performance: null,
    regime: null,
  } as unknown as RiskSummary;
}

describe('computeMetrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(coinGeckoService.getMarketData).mockResolvedValue(
      ['bitcoin', 'ethereum', 'brand-new', 'broken'].map(id => ({ id })) as never
    );
    vi.mocked(loadBenchmarkPrices).mockResolvedValue(benchmark);
    vi.mocked(computeRiskSummary).mockImplementation(async (coinId) => {
      if (coinId === 'broken') throw new Error('throttled');
      return summaryFor(coinId, coinId === 'brand-new' ? null : '2026-10-26');
    });
    vi.mocked(computeScenario).mockImplementation(async (coinId) =>
      coinId === 'ethereum' ? null : ({ coinId, asOf: '2026-10-26' } as Scenario)
    );
    vi.mocked(computeSignals).mockImplementation(async (coinId) =>
      coinId === 'ethereum' ? null : ({ coinId, asOf: '2026-10-26' } as SignalSummary)
    );
    vi.mocked(computePortfolios).mockResolvedValue(portfolios);
  });

  it('stores the portfolios of the same universe after the coins', async () => {
    const result = await computeMetrics({ now, retryDelaysMs: [] });

    expect(vi.mocked(computePortfolios).mock.calls[0]).toEqual([
      ['bitcoin', 'ethereum', 'brand-new', 'broken'].map(id => ({ id })),
      now.getTime(),
    ]);
    expect(savePortfolios).toHaveBeenCalledWith(portfolios, PORTFOLIO_VERSION, '2026-10-26T01:00:00.000Z');
    expect(result.portfolios).toBe('written');
  });

  it('reports portfolios as skipped when too few coins qualify', async () => {
    vi.mocked(computePortfolios).mockResolvedValueOnce(null);
    const result = await computeMetrics({ now, retryDelaysMs: [] });
    expect(savePortfolios).not.toHaveBeenCalled();
    expect(result.portfolios).toBe('skipped');
  });

  it("reports failed portfolios without failing the coins' metrics", async () => {
    vi.mocked(computePortfolios).mockRejectedValueOnce(new Error('did not converge'));
    const result = await computeMetrics({ now, retryDelaysMs: [] });
    expect(result.portfolios).toBe('failed');
    expect(result.written).toBe(2);
    expect(saveMarketSnapshot).toHaveBeenCalledTimes(1);
  });

  it("stores each coin's signal backtests when it has enough history", async () => {
    await computeMetrics({ now, retryDelaysMs: [] });

    expect(computeSignals).toHaveBeenCalledWith('bitcoin', now.getTime());
    expect(saveSignals).toHaveBeenCalledTimes(1);
    expect(saveSignals).toHaveBeenCalledWith({ coinId: 'bitcoin', asOf: '2026-10-26' }, SIGNALS_VERSION, '2026-10-26T01:00:00.000Z');
  });

  it("stores each coin's scenario when it has enough history", async () => {
    await computeMetrics({ now, retryDelaysMs: [] });

    expect(computeScenario).toHaveBeenCalledWith('bitcoin', now.getTime());
    expect(saveScenario).toHaveBeenCalledTimes(1);
    expect(saveScenario).toHaveBeenCalledWith(
      { coinId: 'bitcoin', asOf: '2026-10-26' },
      SCENARIO_VERSION,
      '2026-10-26T01:00:00.000Z'
    );
  });

  it('counts a coin whose scenario fails as failed', async () => {
    vi.mocked(computeScenario).mockRejectedValueOnce(new Error('did not converge'));
    const result = await computeMetrics({ now, retryDelaysMs: [] });
    expect(result.failed).toEqual(['bitcoin', 'broken']);
    expect(result.written).toBe(1);
  });

  it('stores a summary for each coin with prices, under its price date and the current version', async () => {
    const result = await computeMetrics({ now, retryDelaysMs: [] });

    expect(result).toEqual({ coins: 4, written: 2, skipped: ['brand-new'], failed: ['broken'], portfolios: 'written' });
    // Bitcoin's prices are loaded once and shared as every coin's beta benchmark
    expect(loadBenchmarkPrices).toHaveBeenCalledTimes(1);
    expect(computeRiskSummary).toHaveBeenCalledWith('bitcoin', now.getTime(), benchmark);
    expect(computeRiskSummary).toHaveBeenCalledWith('ethereum', now.getTime(), benchmark);
    expect(saveRiskSummary).toHaveBeenCalledWith(
      '2026-10-26',
      summaryFor('bitcoin', '2026-10-26'),
      RISK_SUMMARY_VERSION,
      '2026-10-26T01:00:00.000Z'
    );
    expect(saveRiskSummary).toHaveBeenCalledTimes(2);
  });

  it('stores one market snapshot row with every written coin, dated by the run', async () => {
    await computeMetrics({ now, retryDelaysMs: [] });

    expect(saveMarketSnapshot).toHaveBeenCalledTimes(1);
    const [date, rows, version, computedAt] = vi.mocked(saveMarketSnapshot).mock.calls[0];
    expect([date, version, computedAt]).toEqual(['2026-10-26', RISK_SUMMARY_VERSION, '2026-10-26T01:00:00.000Z']);
    expect(rows.map(r => r.coinId)).toEqual(['bitcoin', 'ethereum']);
    expect(rows[0]).toEqual({
      coinId: 'bitcoin',
      asOf: '2026-10-26',
      volatility30d: 25,
      currentDrawdown: null,
      valueAtRisk95: null,
      regime: null,
      lastDayReturn: null,
      lastDayValueAtRisk95: null,
    });
  });

  it('limits the run to the top coins by market cap', async () => {
    const result = await computeMetrics({ now, retryDelaysMs: [], universeSize: 2 });
    expect(result.coins).toBe(2);
    expect(computeRiskSummary).toHaveBeenCalledTimes(2);
  });

  it('counts a failed save as a failed coin', async () => {
    vi.mocked(saveRiskSummary).mockRejectedValueOnce(new Error('denied'));
    const result = await computeMetrics({ now, retryDelaysMs: [], universeSize: 1 });
    expect(result).toEqual({ coins: 1, written: 0, skipped: [], failed: ['bitcoin'], portfolios: 'written' });
  });
});
