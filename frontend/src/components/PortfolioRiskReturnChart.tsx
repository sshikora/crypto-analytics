import React from 'react';
import { format, parseISO } from 'date-fns';
import {
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { PortfolioSnapshot, PortfolioStrategy } from '../types/crypto';
import { STRATEGIES, STRATEGY_ORDER } from './portfolioStrategies';

interface Point {
  label: string;
  volatility: number;
  windowReturn: number;
  strategy?: PortfolioStrategy;
}

const COIN_COLOR = '#9ca3af';

// Fixed sides for the direct labels: minimum variance is usually the leftmost portfolio, risk parity sits just right of
// it and above market cap, so these keep the four labels apart in most nights' layouts
const LABEL_POSITION: Record<PortfolioStrategy, 'left' | 'right' | 'top' | 'bottom'> = {
  capWeight: 'right',
  minVarianceCapped: 'left',
  riskParity: 'top',
  maxSharpe: 'left',
};

const percent = (x: number) => `${(x * 100).toFixed(0)}%`;

const ChartTooltip: React.FC<{ active?: boolean; payload?: { payload: Point }[] }> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold text-gray-900">{point.label}</p>
      <p className="text-gray-600">Forecast volatility {(point.volatility * 100).toFixed(1)}%</p>
      <p className="text-gray-600">
        90-day return {point.windowReturn >= 0 ? '+' : ''}
        {(point.windowReturn * 100).toFixed(1)}%
      </p>
    </div>
  );
};

export const PortfolioRiskReturnChart: React.FC<{ snapshot: PortfolioSnapshot }> = ({ snapshot }) => {
  const coins: Point[] = snapshot.coins.map(c => ({
    label: `${c.name} (${c.symbol})`,
    volatility: c.annualizedVolatility,
    windowReturn: c.windowReturn,
  }));
  const portfolios = STRATEGY_ORDER.map(strategy => {
    const p = snapshot.portfolios.find(x => x.strategy === strategy);
    return p ? { label: STRATEGIES[strategy].name, volatility: p.forecastVolatility, windowReturn: p.windowReturn, strategy } : null;
  }).filter((p): p is Point & { strategy: PortfolioStrategy } => p !== null);

  return (
    <figure className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600" aria-label="Legend">
        {portfolios.map(p => (
          <li key={p.strategy} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: STRATEGIES[p.strategy].color }} />
            {STRATEGIES[p.strategy].name}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: COIN_COLOR }} />
          Single coins
        </li>
      </ul>
      <div className="h-96 sm:h-80" role="img" aria-label="Forecast volatility against 90-day return for each coin and portfolio">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 12, right: 24, bottom: 24, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              type="number"
              dataKey="volatility"
              name="Forecast volatility"
              tickFormatter={percent}
              stroke="#6b7280"
              fontSize={11}
              domain={[0, 'auto']}
              label={{ value: 'Forecast volatility, annualized', position: 'insideBottom', offset: -14, fontSize: 11, fill: '#6b7280' }}
            />
            <YAxis
              type="number"
              dataKey="windowReturn"
              name="90-day return"
              tickFormatter={percent}
              stroke="#6b7280"
              fontSize={11}
              width={44}
            />
            <ZAxis range={[60, 60]} />
            <ReferenceLine y={0} stroke="#374151" />
            <Tooltip content={<ChartTooltip />} cursor={false} />
            <Scatter data={coins} fill={COIN_COLOR} isAnimationActive={false} />
            {portfolios.map(p => (
              <Scatter
                key={p.strategy}
                data={[p]}
                fill={STRATEGIES[p.strategy].color}
                stroke="#ffffff"
                strokeWidth={2}
                shape={(props: { cx?: number; cy?: number }) => (
                  <circle cx={props.cx} cy={props.cy} r={8} fill={STRATEGIES[p.strategy].color} stroke="#ffffff" strokeWidth={2} />
                )}
                isAnimationActive={false}
              >
                <LabelList
                  dataKey="label"
                  position={LABEL_POSITION[p.strategy]}
                  offset={12}
                  formatter={() => STRATEGIES[p.strategy].short}
                  style={{ fontSize: 11, fill: '#374151', fontWeight: 600, stroke: '#ffffff', strokeWidth: 3, paintOrder: 'stroke' }}
                />
              </Scatter>
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-xs text-gray-500">
        Each dot is one of the {snapshot.coins.length} coins; the large dots are the portfolios. Volatility is the forecast
        from the shrunk covariance; the return is what holding each one from {format(parseISO(snapshot.windowStart), 'MMM d')} would have made,
        which is hindsight.
      </figcaption>
    </figure>
  );
};
