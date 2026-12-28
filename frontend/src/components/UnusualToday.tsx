import React from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { Cryptocurrency, MarketEvent, MarketEventKind, MarketRiskRow } from '../types/crypto';

interface UnusualTodayProps {
  coins: { crypto: Cryptocurrency; risk: MarketRiskRow }[];
  events: MarketEvent[];
  previousComputedAt: string;
}

const LINK = 'text-primary-600 hover:text-primary-700';

function percent(fraction: number): string {
  return `${(Math.abs(fraction) * 100).toFixed(1)}%`;
}

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

function describe(kind: MarketEventKind, risk: MarketRiskRow): string {
  const percentile = risk.regime ? ` (${ordinal(Math.round(risk.regime.volatilityPercentile * 100))} percentile)` : '';
  switch (kind) {
    case 'varBreach':
      return `Fell ${percent(risk.lastDayReturn!)} on ${format(parseISO(risk.asOf), 'MMM d')}, more than its one-day 95% VaR of ${percent(risk.lastDayValueAtRisk95!)}`;
    case 'trendDown':
      return 'Closed below its 200-day average';
    case 'trendUp':
      return 'Closed above its 200-day average';
    case 'volatilityHigh':
      return `30-day volatility moved into the top third of the past year${percentile}`;
    case 'volatilityEased':
      return `30-day volatility left the top third of the past year${percentile}`;
  }
}

export const UnusualToday: React.FC<UnusualTodayProps> = ({ coins, events, previousComputedAt }) => {
  const flagged = coins.flatMap(({ crypto, risk }) => {
    const kinds = events.filter(e => e.coinId === crypto.coinGeckoId).map(e => e.kind);
    return kinds.length ? [{ crypto, risk, kinds }] : [];
  });
  // Snapshots stored before the latest day's VaR existed can't be checked for a loss beyond it
  const varChecked = coins.some(c => c.risk.lastDayReturn != null && c.risk.lastDayValueAtRisk95 != null);
  const checks = [
    ...(varChecked ? ['lost more than its one-day 95% VaR'] : []),
    'closed on the other side of its 200-day average',
    'moved into or out of the top third for volatility',
  ];

  return (
    <section aria-labelledby="unusual-today" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="unusual-today" className="text-xl font-semibold text-gray-900">
          Unusual today
        </h2>
        <p className="text-xs text-gray-500">
          Changes since the {format(parseISO(previousComputedAt.slice(0, 10)), 'MMM d')} run ·{' '}
          <Link to="/methodology#backtesting" className={LINK}>
            VaR backtests
          </Link>{' '}
          ·{' '}
          <Link to="/methodology#regime" className={LINK}>
            regimes
          </Link>
        </p>
      </div>
      {flagged.length > 0 ? (
        <ul className="card divide-y divide-gray-100 py-0">
          {flagged.map(({ crypto, risk, kinds }) => (
            <li key={crypto.coinGeckoId} className="py-3 flex flex-col sm:flex-row sm:gap-4">
              <Link to={`/crypto/${crypto.symbol}?tab=risk`} className={`font-medium sm:w-48 shrink-0 ${LINK}`}>
                {crypto.name} <span className="text-gray-500 font-normal">{crypto.symbol}</span>
              </Link>
              <ul className="text-sm text-gray-700 space-y-0.5">
                {kinds.map(kind => (
                  <li key={kind}>{describe(kind, risk)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card text-sm text-gray-600">
          Nothing unusual among these {coins.length} coins. None {checks.slice(0, -1).join(', ')} or {checks.at(-1)}.
        </p>
      )}
    </section>
  );
};
