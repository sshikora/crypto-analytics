import React, { useState } from 'react';
import { useQuery } from '@apollo/client';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SEO } from '../components/SEO';
import { Tabs, tabId, tabPanelId } from '../components/Tabs';
import { PortfolioRiskReturnChart } from '../components/PortfolioRiskReturnChart';
import { STRATEGIES, STRATEGY_ORDER } from '../components/portfolioStrategies';
import { GET_PORTFOLIOS } from '../services/queries';
import { Portfolio, PortfolioSnapshot, PortfolioStrategy } from '../types/crypto';

const LINK = 'text-primary-600 hover:text-primary-700 font-medium';

const percent = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const signed = (x: number) => `${x >= 0 ? '+' : ''}${percent(x)}`;
const day = (date: string) => format(parseISO(date), 'MMM d, yyyy');

const Swatch: React.FC<{ strategy: PortfolioStrategy }> = ({ strategy }) => (
  <span
    aria-hidden="true"
    className="inline-block h-3 w-3 flex-none rounded-full"
    style={{ backgroundColor: STRATEGIES[strategy].color }}
  />
);

const PortfolioCard: React.FC<{ portfolio: Portfolio }> = ({ portfolio }) => {
  const info = STRATEGIES[portfolio.strategy];
  return (
    <div className="card flex flex-col gap-3">
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 font-semibold text-gray-900">
          <Swatch strategy={portfolio.strategy} />
          {info.name}
        </h3>
        <p className="text-sm text-gray-600">{info.description}</p>
      </div>
      <dl className="mt-auto grid grid-cols-3 gap-2 border-t pt-3 text-sm">
        <div>
          <dt className="text-xs text-gray-500">Forecast volatility</dt>
          <dd className="text-lg font-bold text-gray-900">{percent(portfolio.forecastVolatility, 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">90-day return</dt>
          <dd className="text-lg font-bold text-gray-900">{signed(portfolio.windowReturn)}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Effective coins</dt>
          <dd className="text-lg font-bold text-gray-900">
            {portfolio.effectiveHoldings.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-gray-500">of {portfolio.holdings.length} held</span>
          </dd>
        </div>
      </dl>
    </div>
  );
};

const Bar: React.FC<{ value: number; scale: number; color: string }> = ({ value, scale, color }) => (
  <div className="flex items-center gap-2">
    <div className="hidden sm:block h-2.5 w-40 flex-none" aria-hidden="true">
      <div className="h-full rounded-r" style={{ width: `${(value / scale) * 100}%`, backgroundColor: color }} />
    </div>
    <span className="tabular-nums">{percent(value)}</span>
  </div>
);

const Holdings: React.FC<{ snapshot: PortfolioSnapshot; portfolio: Portfolio }> = ({ snapshot, portfolio }) => {
  const coins = new Map(snapshot.coins.map(c => [c.coinId, c]));
  const rows = [...portfolio.holdings].sort((a, b) => b.weight - a.weight);
  const scale = Math.max(...rows.flatMap(h => [h.weight, h.riskShare]));
  const largestRisk = rows.reduce((top, h) => (h.riskShare > top.riskShare ? h : top));
  const color = STRATEGIES[portfolio.strategy].color;
  const unheld = snapshot.coins.length - portfolio.holdings.length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-700">
        {coins.get(largestRisk.coinId)!.name} carries the most risk: {percent(largestRisk.weight)} of the weight and{' '}
        {percent(largestRisk.riskShare)} of the risk.
        {unheld === 1 && ' The other coin gets no weight.'}
        {unheld > 1 && ` The other ${unheld} coins get no weight.`}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-gray-500">
              <th className="py-2 pr-3 sm:pr-4 font-medium">Coin</th>
              <th className="py-2 pr-3 sm:pr-4 font-medium">Weight</th>
              <th className="py-2 pr-3 sm:pr-4 font-medium">Share of risk</th>
              <th className="py-2 pr-3 sm:pr-4 font-medium text-right">Volatility</th>
              <th className="py-2 font-medium text-right">90-day return</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(h => {
              const coin = coins.get(h.coinId)!;
              return (
                <tr key={h.coinId} className="border-b border-gray-100">
                  <td className="py-1.5 pr-3 sm:pr-4 whitespace-nowrap">
                    <Link to={`/crypto/${coin.symbol}`} className="font-medium text-gray-900 hover:text-primary-600">
                      {coin.symbol}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3 sm:pr-4">
                    <Bar value={h.weight} scale={scale} color={color} />
                  </td>
                  <td className="py-1.5 pr-3 sm:pr-4">
                    <Bar value={h.riskShare} scale={scale} color="#4b5563" />
                  </td>
                  <td className="py-1.5 pr-3 sm:pr-4 text-right tabular-nums">{percent(coin.annualizedVolatility, 0)}</td>
                  <td className="py-1.5 text-right tabular-nums">{signed(coin.windowReturn)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const Portfolios: React.FC = () => {
  const { data, loading, error } = useQuery(GET_PORTFOLIOS);
  const [selected, setSelected] = useState<PortfolioStrategy>('minVarianceCapped');

  if (loading) return <LoadingSpinner />;
  if (error) return <div className="text-red-500 p-4">Error: {error.message}</div>;

  const snapshot: PortfolioSnapshot | null = data?.portfolios ?? null;
  const portfolios = snapshot
    ? STRATEGY_ORDER.map(s => snapshot.portfolios.find(p => p.strategy === s)).filter((p): p is Portfolio => !!p)
    : [];
  const current = portfolios.find(p => p.strategy === selected);

  return (
    <>
      <SEO
        title="Crypto Portfolios - Minimum Variance, Risk Parity and Market Cap | CryptoQuantLab"
        description="Four long-only portfolios of the 20 largest cryptocurrencies, rebuilt nightly: what each holds, each coin's share of the risk, and forecast volatility from a shrunk covariance."
        keywords="crypto portfolio, minimum variance portfolio, risk parity crypto, crypto diversification, covariance shrinkage"
        canonicalUrl="/portfolios"
      />
      <div className="space-y-8">
        <div className="max-w-3xl space-y-3">
          <h1 className="text-3xl font-bold text-gray-900">Model portfolios</h1>
          <p className="text-gray-600">
            Four ways to hold the {snapshot?.coins.length ?? 20} largest coins, rebuilt every night from the last 90 days of
            returns. Each shows what it holds, how much of the risk each coin carries, and its forecast volatility.
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <Link to="/research/minimum-variance-weight-cap" className={LINK}>
              Why minimum variance is capped →
            </Link>
            <Link to="/methodology#portfolios" className={LINK}>
              How they are built →
            </Link>
            <Link to="/portfolio" className={LINK}>
              Measure your own holdings →
            </Link>
          </div>
        </div>

        {!snapshot ? (
          <div className="card text-gray-600">
            The portfolios are computed by the nightly run and will appear after it next completes.
          </div>
        ) : (
          <>
            <section aria-labelledby="portfolio-summary" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="portfolio-summary" className="text-xl font-semibold text-gray-900">
                  The four portfolios
                </h2>
                <p className="text-xs text-gray-500">
                  {snapshot.observations} daily returns, {day(snapshot.windowStart)} to {day(snapshot.asOf)}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {portfolios.map(p => (
                  <PortfolioCard key={p.strategy} portfolio={p} />
                ))}
              </div>
            </section>

            <section aria-labelledby="risk-return" className="card space-y-3">
              <h2 id="risk-return" className="text-xl font-semibold text-gray-900">
                Risk and return
              </h2>
              <PortfolioRiskReturnChart snapshot={snapshot} />
            </section>

            <section aria-labelledby="holdings" className="card space-y-4">
              <h2 id="holdings" className="text-xl font-semibold text-gray-900">
                What each portfolio holds
              </h2>
              <Tabs
                tabs={portfolios.map(p => ({ id: p.strategy, label: STRATEGIES[p.strategy].short }))}
                selected={selected}
                onSelect={setSelected}
                idPrefix="portfolio"
                label="Portfolios"
              />
              {current && (
                <div role="tabpanel" id={tabPanelId('portfolio', selected)} aria-labelledby={tabId('portfolio', selected)}>
                  <Holdings snapshot={snapshot} portfolio={current} />
                </div>
              )}
            </section>

            <section aria-labelledby="how-built" className="card space-y-3 text-sm text-gray-700">
              <h2 id="how-built" className="text-xl font-semibold text-gray-900">
                How they are built
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Coins:</strong> the {snapshot.coins.length} largest by market cap with a close on each of the last 91
                  days and daily volatility of at least 0.5%. That leaves out stablecoins and tokenized funds; tokenized gold
                  and loans are left out by name.
                </li>
                <li>
                  <strong>Covariance:</strong> the {snapshot.observations} daily returns, shrunk {percent(snapshot.shrinkage, 0)}{' '}
                  of the way towards a matrix where every pair has the average correlation, now{' '}
                  {snapshot.averageCorrelation.toFixed(2)}. With 20 coins and 90 days the raw estimate is too noisy for an
                  optimizer.
                </li>
                <li>
                  <strong>Effective coins</strong> is how many equal holdings the weights act like: one over the sum of
                  squared weights. Twenty coins in equal parts count 20; mostly one coin counts close to 1.
                </li>
                <li>
                  <strong>Share of risk</strong> is each coin's contribution to the portfolio's variance; the shares add up to
                  100%. A coin's share is larger than its weight when it is more volatile or moves more with the rest.
                </li>
                <li>
                  <strong>Limits:</strong> 90 days is a short history, the forecast assumes the next months look like the last
                  three, and there are no transaction costs. The highest-Sharpe portfolio chases the window's winners: in the{' '}
                  <Link to="/research/minimum-variance-weight-cap" className={LINK}>
                    backtest
                  </Link>{' '}
                  it was the riskiest and traded about half its weight every month.
                </li>
              </ul>
            </section>
          </>
        )}
      </div>
    </>
  );
};
