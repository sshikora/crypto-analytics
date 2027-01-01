import { GraphQLError } from 'graphql';
import type { Holding } from '../db/holdingsDynamodb';
import { getHoldingsRisk } from '../services/holdingsRiskService';
import { deleteUserHoldings, getUserHoldings, HoldingsValidationError, saveUserHoldings } from '../services/holdingsService';

type Context = { user: { sub: string } | null };

function userIdFrom(context: Context): string {
  if (!context.user) {
    throw new GraphQLError('Sign in to keep a portfolio.', { extensions: { code: 'UNAUTHENTICATED' } });
  }
  return context.user.sub;
}

// Holdings are personal financial data, so nothing here logs them
export const holdingsResolvers = {
  Query: {
    myHoldings: (_: unknown, __: unknown, context: Context) => getUserHoldings(userIdFrom(context)),
    myHoldingsRisk: (_: unknown, __: unknown, context: Context) => getHoldingsRisk(userIdFrom(context)),
  },
  Mutation: {
    saveHoldings: async (_: unknown, { holdings }: { holdings: Holding[] }, context: Context) => {
      const userId = userIdFrom(context);
      try {
        return await saveUserHoldings(userId, holdings);
      } catch (error) {
        if (error instanceof HoldingsValidationError) {
          throw new GraphQLError(error.message, { extensions: { code: 'BAD_USER_INPUT' } });
        }
        throw error;
      }
    },
    deleteHoldings: async (_: unknown, __: unknown, context: Context) => {
      await deleteUserHoldings(userIdFrom(context));
      return true;
    },
  },
};
