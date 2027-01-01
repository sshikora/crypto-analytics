import React from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import type { CoveredCoin, HoldingsRisk } from '../types/holdings';

const LINK = 'text-primary-600 hover:text-primary-700 font-medium';
const MIN_VAR_DAYS = 240;

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const price = (x: number) =>
  x.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: x < 1 ? 4 : undefined, maximumFractionDigits: x < 1 ? undefined : 2 });
const percent = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const quantity = (q: number) => q.toLocaleString('en-US', { maximumFractionDigits: 8 });
const day = (date: string) => format(parseISO(date), 'MMM d, yyyy');
const list = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const Stat: React.FC<{ label: string; value: string; note?: string }> = ({ label, value, note }) => (
  <div>
    <dt className="text-xs text-gray-500">{label}</dt>
    <dd className="text-2xl font-bold text-gray-900 tabular-nums">{value}</dd>
    {note && <dd className="text-xs text-gray-500">{note}</dd>}
  </div>
);

const Bar: React.FC<{ value: number | null; scale: number; color: string }> = ({ value, scale, color }) => (
  <div className="flex items-center gap-2">
    <div className="hidden sm:block h-2.5 w-32 flex-none" aria-hidden="true">
      {value !== null && (
        <div className="h-full rounded-r" style={{ width: `${(Math.max(value, 0) / scale) * 100}%`, backgroundColor: color }} />
      )}
    </div>
    <span className="tabular-nums">{value === null ? '—' : percent(value)}</span>
  </div>
);

// Blue for coins that move together, fading to white at zero and orange below it
function correlationColor(c: number): string {
  const strength = Math.min(Math.abs(c), 1);
  return c >= 0 ? `rgba(37, 99, 235, ${strength * 0.75})` : `rgba(234, 88, 12, ${strength * 0.75})`;
}

const Correlations: React.FC<{ risk: HoldingsRisk; symbols: string[] }> = ({ risk, symbols }) => {
  const matrix = risk.volatility!.correlations;
  return (
    <div className="overflow-x-auto">
      <table className="text-xs tabular-nums">
        <thead>
          <tr>
            <th className="p-1" />
            {symbols.map(s => (
              <th key={s} scope="col" className="p-1 font-medium text-gray-600">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={symbols[i]}>
              <th scope="row" className="p-1 pr-2 text-left font-medium text-gray-600">
                {symbols[i]}
              </th>
              {row.map((c, j) => (
                <td
                  key={symbols[j]}
                  className={`h-8 min-w-[2.75rem] p-1 text-center ${c !== null && c > 0.55 ? 'text-white' : 'text-gray-800'}`}
                  style={{ backgroundColor: c === null ? '#f3f4f6' : correlationColor(c) }}
                >
                  {c === null ? '—' : c.toFixed(2)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const HoldingsRiskReport: React.FC<{ risk: HoldingsRisk; coins: Map<string, CoveredCoin> }> = ({ risk, coins }) => {
  const symbol = (coinId: string) => coins.get(coinId)?.symbol ?? coinId;
  const name = (coinId: string) => coins.get(coinId)?.name ?? coinId;
  const { volatility, valueAtRisk } = risk;
  const shares = risk.holdings.map(h => h.riskShare).filter((s): s is number => s !== null);
  const scale = Math.max(...risk.holdings.map(h => h.weight), ...shares);
  const largestRisk = shares.length
    ? risk.holdings.reduce((top, h) => ((h.riskShare ?? -1) > (top.riskShare ?? -1) ? h : top))
    : null;
  const filled = risk.holdings.filter(h => h.filledDays > 0);
  const windowStart = format(new Date(Date.parse(`${risk.asOf}T00:00:00Z`) - risk.observations * 86_400_000), 'MMM d, yyyy');
  const backtest = valueAtRisk?.backtest;

  return (
    <div className="space-y-6">
      <section aria-labelledby="risk-summary" className="card space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="risk-summary" className="text-xl font-semibold text-gray-900">
            Your portfolio&apos;s risk
          </h2>
          <p className="text-xs text-gray-500">At the {day(risk.asOf)} close</p>
        </div>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Stat label="Value" value={money.format(risk.value)} />
          {valueAtRisk && (
            <Stat
              label="One-day 95% VaR"
              value={money.format(valueAtRisk.valueAtRiskUsd)}
              note={`${percent(valueAtRisk.valueAtRisk)}; in Bitcoin ${money.format(valueAtRisk.bitcoinValueAtRiskUsd)}`}
            />
          )}
          {volatility && (
            <Stat
              label="Volatility, annualized"
              value={percent(volatility.annualizedVolatility, 0)}
              note={`Bitcoin ${percent(volatility.bitcoinAnnualizedVolatility, 0)}`}
            />
          )}
          <Stat
            label="Effective coins"
            value={risk.effectiveHoldings.toFixed(1)}
            note={`of ${risk.holdings.length} held`}
          />
        </dl>
        {valueAtRisk && (
          <p className="text-sm text-gray-700">
            On about one day in 20, the model expects the portfolio to lose at least{' '}
            {money.format(valueAtRisk.valueAtRiskUsd)}, and on those days {money.format(valueAtRisk.expectedShortfallUsd)} on
            average (the expected shortfall). The same {money.format(risk.value)} in Bitcoin alone would have a VaR of{' '}
            {money.format(valueAtRisk.bitcoinValueAtRiskUsd)}.
          </p>
        )}
        {volatility && volatility.betaToBitcoin !== null && (
          <p className="text-sm text-gray-700">
            Over the last {volatility.windowDays} days the portfolio moved {volatility.betaToBitcoin.toFixed(2)}× as much as
            Bitcoin on average
            {volatility.correlationToBitcoin !== null && `, with a correlation of ${volatility.correlationToBitcoin.toFixed(2)}`}.
            {volatility.diversificationRatio !== null &&
              ` Its volatility is ${percent(1 - 1 / volatility.diversificationRatio, 0)} below the weighted average of its coins' volatilities.`}
          </p>
        )}
        {!volatility && (
          <p className="text-sm text-gray-600">
            Volatility needs 90 days of prices for every holding; these holdings share {risk.observations}.
          </p>
        )}
        {volatility && !valueAtRisk && (
          <p className="text-sm text-gray-600">
            {risk.observations < MIN_VAR_DAYS
              ? `VaR needs ${MIN_VAR_DAYS} days of prices for every holding, 180 to fit and 60 to check it; these holdings share ${risk.observations}.`
              : 'The portfolio barely moved, so there is no VaR to estimate.'}
          </p>
        )}
      </section>

      <section aria-labelledby="holdings-risk" className="card space-y-3">
        <h2 id="holdings-risk" className="text-xl font-semibold text-gray-900">
          Where the risk comes from
        </h2>
        {largestRisk && (
          <p className="text-sm text-gray-700">
            {name(largestRisk.coinId)} carries the most risk: {percent(largestRisk.weight)} of the value and{' '}
            {percent(largestRisk.riskShare!)} of the risk.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-gray-500">
                <th className="py-2 pr-3 font-medium">Coin</th>
                <th className="py-2 pr-3 font-medium text-right">Quantity</th>
                <th className="py-2 pr-3 font-medium text-right">Price</th>
                <th className="py-2 pr-3 font-medium text-right">Value</th>
                <th className="py-2 pr-3 font-medium">Weight</th>
                <th className="py-2 pr-3 font-medium">Share of risk</th>
                <th className="py-2 font-medium text-right">Volatility</th>
              </tr>
            </thead>
            <tbody>
              {risk.holdings.map(h => (
                <tr key={h.coinId} className="border-b border-gray-100">
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    <Link to={`/crypto/${symbol(h.coinId)}`} className="font-medium text-gray-900 hover:text-primary-600">
                      {symbol(h.coinId)}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{quantity(h.quantity)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{price(h.price)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money.format(h.value)}</td>
                  <td className="py-1.5 pr-3">
                    <Bar value={h.weight} scale={scale} color="#2563eb" />
                  </td>
                  <td className="py-1.5 pr-3">
                    <Bar value={h.riskShare} scale={scale} color="#4b5563" />
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {h.annualizedVolatility === null ? '—' : percent(h.annualizedVolatility, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500">
          Share of risk is each coin&apos;s contribution to the portfolio&apos;s variance; the shares add up to 100%. A coin
          carries more risk than its weight when it is more volatile or moves with the rest.
        </p>
      </section>

      {volatility && risk.holdings.length > 1 && (
        <section aria-labelledby="holdings-correlations" className="card space-y-3">
          <h2 id="holdings-correlations" className="text-xl font-semibold text-gray-900">
            How your coins move together
          </h2>
          <p className="text-sm text-gray-700">
            Correlations of daily returns over the last {volatility.windowDays} days. Near 1, two coins rise and fall
            together and diversify each other little.
            {volatility.averageCorrelation !== null && ` The average pair is ${volatility.averageCorrelation.toFixed(2)}.`}
          </p>
          <Correlations risk={risk} symbols={risk.holdings.map(h => symbol(h.coinId))} />
        </section>
      )}

      {valueAtRisk && backtest && (
        <section aria-labelledby="holdings-backtest" className="card space-y-2">
          <h2 id="holdings-backtest" className="text-xl font-semibold text-gray-900">
            Has the VaR held up?
          </h2>
          <p className="text-sm text-gray-700">
            Each of the last {backtest.days} days was checked against the VaR the model gave the day before, for these
            holdings. The loss went beyond it on {backtest.exceptions} {backtest.exceptions === 1 ? 'day' : 'days'}, where
            about {backtest.expectedExceptions.toFixed(0)} would be expected.{' '}
            {backtest.passes
              ? 'That is consistent with a 95% VaR.'
              : backtest.exceptions > backtest.expectedExceptions
                ? 'That is more than a 95% VaR should allow, so treat it as understating the risk.'
                : 'That is fewer than a 95% VaR should allow, so it may overstate the risk.'}{' '}
            <Link to="/methodology#backtesting" className={LINK}>
              How VaR is tested
            </Link>
          </p>
        </section>
      )}

      <section aria-labelledby="holdings-method" className="card space-y-3 text-sm text-gray-700">
        <h2 id="holdings-method" className="text-xl font-semibold text-gray-900">
          How it is measured
        </h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            Each coin is valued at its {day(risk.asOf)} daily close, so the value differs from live prices during the day.
            The figures update when you save and after each night&apos;s prices.
          </li>
          <li>
            Today&apos;s weights are applied to each past day&apos;s returns, {risk.observations} of them from{' '}
            {windowStart}, which is how the risk of the portfolio you hold now is usually measured.
          </li>
          {volatility && (
            <li>
              Volatility uses the last {volatility.windowDays} days with the covariance shrunk{' '}
              {percent(volatility.shrinkage, 0)} of the way towards equal correlations, as the{' '}
              <Link to="/methodology#portfolios" className={LINK}>
                model portfolios
              </Link>{' '}
              do.
            </li>
          )}
          {valueAtRisk && (
            <li>
              VaR and expected shortfall come from a GARCH-filtered historical simulation on the last{' '}
              {valueAtRisk.windowDays} days, the method the coin pages lead with.{' '}
              <Link to="/methodology#value-at-risk" className={LINK}>
                Methodology
              </Link>
            </li>
          )}
          {filled.length > 0 && (
            <li>
              CoinGecko has no price for {list(filled.map(h => `${symbol(h.coinId)} on ${h.filledDays} ${h.filledDays === 1 ? 'day' : 'days'}`))}{' '}
              in this span, when it didn&apos;t trade; the last price is carried forward, as if it didn&apos;t move.
            </li>
          )}
          <li>These are estimates from past prices, not forecasts you can rely on, and not advice.</li>
        </ul>
      </section>
    </div>
  );
};
