import React, { useMemo } from 'react';
import { ApolloError, useMutation, useQuery } from '@apollo/client';
import { Link } from 'react-router-dom';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SEO } from '../components/SEO';
import { HoldingsEditor } from '../components/HoldingsEditor';
import { HoldingsRiskReport } from '../components/HoldingsRiskReport';
import { useAuth } from '../context/AuthContext';
import { GET_MARKET_RISK, GET_TOP_CRYPTOCURRENCIES } from '../services/queries';
import { DELETE_HOLDINGS, GET_MY_HOLDINGS, GET_MY_HOLDINGS_RISK, SAVE_HOLDINGS } from '../services/holdingsQueries';
import type { Cryptocurrency, MarketRiskRow } from '../types/crypto';
import type { CoveredCoin, Holding, HoldingsRisk, SavedHoldings } from '../types/holdings';

const LINK = 'text-primary-600 hover:text-primary-700 font-medium';

function errorMessage(error: ApolloError | undefined): string | undefined {
  if (!error) return undefined;
  return error.graphQLErrors[0]?.message ?? 'Something went wrong. Try again in a moment.';
}

const SignInPrompt: React.FC = () => (
  <div className="card space-y-3">
    <p className="text-gray-700">
      Sign in to enter what you hold and see its value, volatility, one-day Value at Risk in dollars, which coins carry the
      risk, and how they move together. Your holdings are visible only to you.
    </p>
    <div className="flex gap-3">
      <Link to="/login?next=/portfolio" className="btn btn-primary">
        Sign in
      </Link>
      <Link to="/signup" className="btn btn-secondary">
        Create an account
      </Link>
    </div>
  </div>
);

const Portfolio: React.FC = () => {
  const coinsQuery = useQuery(GET_TOP_CRYPTOCURRENCIES, { variables: { limit: 100 } });
  const marketQuery = useQuery(GET_MARKET_RISK);
  const holdingsQuery = useQuery(GET_MY_HOLDINGS, { fetchPolicy: 'network-only' });
  const saved: SavedHoldings | undefined = holdingsQuery.data?.myHoldings;
  const riskQuery = useQuery(GET_MY_HOLDINGS_RISK, { fetchPolicy: 'network-only', skip: !saved?.holdings.length });
  const refetchQueries = [{ query: GET_MY_HOLDINGS }, { query: GET_MY_HOLDINGS_RISK }];
  const [saveHoldings, saving] = useMutation(SAVE_HOLDINGS, { refetchQueries, awaitRefetchQueries: true });
  const [deleteHoldings, deleting] = useMutation(DELETE_HOLDINGS, { refetchQueries: [{ query: GET_MY_HOLDINGS }], awaitRefetchQueries: true });

  // The coins the nightly models cover, largest first, with today's price
  const coins: CoveredCoin[] = useMemo(() => {
    const covered = new Set<string>((marketQuery.data?.marketRisk?.rows ?? []).map((r: MarketRiskRow) => r.coinId));
    return ((coinsQuery.data?.topCryptocurrencies ?? []) as Cryptocurrency[])
      .filter(c => covered.has(c.coinGeckoId))
      .map(c => ({ coinId: c.coinGeckoId, symbol: c.symbol.toUpperCase(), name: c.name, price: c.currentPrice ?? null }));
  }, [coinsQuery.data, marketQuery.data]);
  const byId = useMemo(() => new Map(coins.map(c => [c.coinId, c])), [coins]);

  if (coinsQuery.loading || marketQuery.loading || holdingsQuery.loading) return <LoadingSpinner />;
  const loadError = coinsQuery.error ?? marketQuery.error ?? holdingsQuery.error;
  if (loadError) return <div className="text-red-500 p-4">Error: {errorMessage(loadError)}</div>;

  const holdings = saved?.holdings ?? [];
  const risk: HoldingsRisk | null = riskQuery.data?.myHoldingsRisk ?? null;
  const save = (next: Holding[]) => {
    saveHoldings({ variables: { holdings: next } }).catch(() => undefined);
  };
  const remove = () => {
    deleteHoldings().catch(() => undefined);
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="holdings-editor" className="card space-y-4">
        <div className="space-y-1">
          <h2 id="holdings-editor" className="text-xl font-semibold text-gray-900">
            What you hold
          </h2>
          <p className="text-sm text-gray-600">
            Up to 30 of the {coins.length} coins the nightly risk models cover, stablecoins included. Enter the quantity of
            each, not its dollar value.
          </p>
        </div>
        <HoldingsEditor
          key={saved?.updatedAt ?? 'none'}
          coins={coins}
          saved={holdings}
          saving={saving.loading || deleting.loading}
          error={errorMessage(saving.error ?? deleting.error)}
          onSave={save}
          onDelete={remove}
        />
      </section>

      {holdings.length > 0 &&
        (riskQuery.loading ? (
          <LoadingSpinner />
        ) : riskQuery.error ? (
          <div className="card text-red-600">{errorMessage(riskQuery.error)}</div>
        ) : risk ? (
          <HoldingsRiskReport risk={risk} coins={byId} />
        ) : null)}
    </div>
  );
};

export const MyPortfolio: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <>
      <SEO
        title="My Crypto Portfolio Risk - Value at Risk, Volatility and Correlations | CryptoQuantLab"
        description="Enter the coins you hold and see your portfolio's one-day Value at Risk in dollars, volatility against Bitcoin, which coins carry the risk, and how they move together."
        keywords="crypto portfolio risk, portfolio value at risk, crypto portfolio tracker, crypto correlation, risk contribution"
        canonicalUrl="/portfolio"
      />
      {/* ph-no-capture keeps holdings and amounts out of analytics */}
      <div className="space-y-6 ph-no-capture">
        <div className="max-w-3xl space-y-3">
          <h1 className="text-3xl font-bold text-gray-900">My portfolio</h1>
          <p className="text-gray-600">
            The risk of what you hold, measured with the same models as the coin pages: value, volatility, a one-day Value at
            Risk in dollars with its backtest, each coin&apos;s share of the risk, and how your coins move together.
          </p>
          <Link to="/portfolios" className={`${LINK} text-sm`}>
            Compare with the model portfolios →
          </Link>
        </div>
        {isLoading ? <LoadingSpinner /> : isAuthenticated ? <Portfolio /> : <SignInPrompt />}
      </div>
    </>
  );
};
