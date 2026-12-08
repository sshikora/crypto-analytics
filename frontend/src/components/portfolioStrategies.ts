import { PortfolioStrategy } from '../types/crypto';

export interface StrategyInfo {
  name: string;
  short: string;
  description: string;
  // Categorical slots checked together for color-vision separation; each portfolio keeps its color everywhere
  color: string;
}

export const STRATEGIES: Record<PortfolioStrategy, StrategyInfo> = {
  capWeight: {
    name: 'Market-cap weighted',
    short: 'Market cap',
    description: 'Each coin in proportion to its market value, as an index fund would hold them.',
    color: '#eda100',
  },
  minVarianceCapped: {
    name: 'Minimum variance, 20% cap',
    short: 'Min variance',
    description: 'The least volatile mix, with no coin above 20% so one quiet coin can’t take over.',
    color: '#2a78d6',
  },
  riskParity: {
    name: 'Risk parity',
    short: 'Risk parity',
    description: 'Every coin carries the same share of the risk, so quieter coins get more weight.',
    color: '#1baf7a',
  },
  maxSharpe: {
    name: 'Highest Sharpe (hindsight)',
    short: 'Highest Sharpe',
    description:
      'The mix with the best return per unit of risk over the last 90 days. It describes the past, not what to buy.',
    color: '#e87ba4',
  },
};

export const STRATEGY_ORDER: PortfolioStrategy[] = ['capWeight', 'minVarianceCapped', 'riskParity', 'maxSharpe'];
