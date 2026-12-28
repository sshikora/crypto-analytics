import { describe, expect, it } from 'vitest';
import { marketEvents } from './marketEvents';
import type { MarketRiskRow } from './riskService';
import type { VolatilityLevel } from '../models/regime';

function row(coinId: string, overrides: Partial<MarketRiskRow> = {}, trend: 'up' | 'down' = 'up', level: VolatilityLevel = 'normal'): MarketRiskRow {
  return {
    coinId,
    asOf: '2026-12-27',
    volatility30d: 50,
    currentDrawdown: -0.2,
    valueAtRisk95: 0.05,
    regime: { trend, movingAverage: 100, priceToMovingAverage: 1, volatilityPercentile: 0.5, volatilityLevel: level },
    lastDayReturn: -0.01,
    lastDayValueAtRisk95: 0.05,
    ...overrides,
  };
}

describe('marketEvents', () => {
  it('flags a loss beyond the VaR that applied to the day, and not one equal to it or a gain', () => {
    const latest = [
      row('beyond', { lastDayReturn: -0.08 }),
      row('equal', { lastDayReturn: -0.05 }),
      row('gain', { lastDayReturn: 0.12 }),
    ];
    expect(marketEvents(latest, null)).toEqual([{ coinId: 'beyond', kind: 'varBreach' }]);
  });

  it('skips the VaR check for rows without the latest day, as in snapshots stored before it existed', () => {
    const { lastDayReturn: _r, lastDayValueAtRisk95: _v, ...older } = row('older', { lastDayReturn: -0.5 });
    expect(marketEvents([older, row('no-var', { lastDayReturn: -0.5, lastDayValueAtRisk95: null })], null)).toEqual([]);
  });

  it('flags a close on the other side of the 200-day average since the previous snapshot', () => {
    const previous = [row('fell', {}, 'up'), row('rose', {}, 'down'), row('same', {}, 'down')];
    const latest = [row('fell', {}, 'down'), row('rose', {}, 'up'), row('same', {}, 'down')];
    expect(marketEvents(latest, previous)).toEqual([
      { coinId: 'fell', kind: 'trendDown' },
      { coinId: 'rose', kind: 'trendUp' },
    ]);
  });

  it('flags moves into and out of high volatility, but not between low and normal', () => {
    const previous = [row('spiked', {}, 'up', 'normal'), row('eased', {}, 'up', 'high'), row('calm', {}, 'up', 'low')];
    const latest = [row('spiked', {}, 'up', 'high'), row('eased', {}, 'up', 'low'), row('calm', {}, 'up', 'normal')];
    expect(marketEvents(latest, previous)).toEqual([
      { coinId: 'spiked', kind: 'volatilityHigh' },
      { coinId: 'eased', kind: 'volatilityEased' },
    ]);
  });

  it('lists every event for a coin, and compares only coins with a regime in both snapshots', () => {
    const previous = [row('both', {}, 'up', 'normal'), row('lost-regime', {}, 'up'), row('left-universe', {}, 'up')];
    const latest = [
      row('both', { lastDayReturn: -0.2 }, 'down', 'high'),
      row('lost-regime', { regime: null }),
      row('new-coin', {}, 'down'),
    ];
    expect(marketEvents(latest, previous)).toEqual([
      { coinId: 'both', kind: 'varBreach' },
      { coinId: 'both', kind: 'trendDown' },
      { coinId: 'both', kind: 'volatilityHigh' },
    ]);
  });
});
