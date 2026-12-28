import type { MarketRiskRow } from './riskService';

export type MarketEventKind = 'varBreach' | 'trendDown' | 'trendUp' | 'volatilityHigh' | 'volatilityEased';

export interface MarketEvent {
  coinId: string;
  kind: MarketEventKind;
}

// What changed in the nightly models: a loss beyond the VaR that applied to the day, and, against the previous
// snapshot, a close on the other side of the 200-day average or a move into or out of the high-volatility third
export function marketEvents(latest: MarketRiskRow[], previous: MarketRiskRow[] | null): MarketEvent[] {
  const before = new Map((previous ?? []).map(row => [row.coinId, row]));

  return latest.flatMap(row => {
    const kinds: MarketEventKind[] = [];
    if (row.lastDayReturn != null && row.lastDayValueAtRisk95 != null && row.lastDayReturn < -row.lastDayValueAtRisk95) {
      kinds.push('varBreach');
    }

    const was = before.get(row.coinId)?.regime;
    const now = row.regime;
    if (was && now) {
      if (was.trend !== now.trend) kinds.push(now.trend === 'down' ? 'trendDown' : 'trendUp');
      if (was.volatilityLevel !== 'high' && now.volatilityLevel === 'high') kinds.push('volatilityHigh');
      if (was.volatilityLevel === 'high' && now.volatilityLevel !== 'high') kinds.push('volatilityEased');
    }
    return kinds.map(kind => ({ coinId: row.coinId, kind }));
  });
}
