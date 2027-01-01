import { deleteHoldings, getHoldings, Holding, putHoldings } from '../db/holdingsDynamodb';
import { getMarketRisk } from './riskService';

export const MAX_HOLDINGS = 30;
// Far beyond any real position, so a typo like a pasted account number is caught
export const MAX_QUANTITY = 1e12;

export class HoldingsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HoldingsValidationError';
  }
}

export interface UserHoldings {
  holdings: Holding[];
  updatedAt: string | null;
}

export async function getUserHoldings(userId: string): Promise<UserHoldings> {
  const stored = await getHoldings(userId);
  return { holdings: stored?.holdings ?? [], updatedAt: stored?.updatedAt ?? null };
}

// Holdings are limited to the coins in the nightly models, which are the ones with stored daily prices to value and
// measure them. An empty list deletes the user's holdings.
export async function saveUserHoldings(userId: string, holdings: Holding[], now = new Date()): Promise<UserHoldings> {
  if (holdings.length === 0) {
    await deleteHoldings(userId);
    return { holdings: [], updatedAt: null };
  }
  if (holdings.length > MAX_HOLDINGS) {
    throw new HoldingsValidationError(`A portfolio can hold up to ${MAX_HOLDINGS} coins`);
  }
  if (new Set(holdings.map(h => h.coinId)).size !== holdings.length) {
    throw new HoldingsValidationError('Each coin can appear only once');
  }
  const badQuantity = holdings.find(h => !Number.isFinite(h.quantity) || h.quantity <= 0 || h.quantity > MAX_QUANTITY);
  if (badQuantity) {
    throw new HoldingsValidationError(`The quantity for ${badQuantity.coinId} must be a positive number`);
  }

  const market = await getMarketRisk();
  const covered = new Set(market?.rows.map(row => row.coinId) ?? []);
  const uncovered = holdings.filter(h => !covered.has(h.coinId)).map(h => h.coinId);
  if (uncovered.length > 0) {
    throw new HoldingsValidationError(
      `Only the coins in the nightly risk models can be added. Not covered: ${uncovered.join(', ')}`
    );
  }

  const updatedAt = now.toISOString();
  const cleaned = holdings.map(({ coinId, quantity }) => ({ coinId, quantity }));
  await putHoldings(userId, cleaned, updatedAt);
  return { holdings: cleaned, updatedAt };
}

export async function deleteUserHoldings(userId: string): Promise<void> {
  await deleteHoldings(userId);
}
