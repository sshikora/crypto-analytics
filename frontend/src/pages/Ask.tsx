import React, { useState } from 'react';
import { ApolloError, useMutation, useQuery } from '@apollo/client';
import { Link } from 'react-router-dom';
import { AgentAnswerText } from '../components/AgentAnswerText';
import { Disclaimer } from '../components/Disclaimer';
import { DataAttribution } from '../components/DataAttribution';
import { SEO } from '../components/SEO';
import { useAuth } from '../context/AuthContext';
import { ASK_AGENT, GET_AGENT_QUOTA } from '../services/queries';

const MAX_LENGTH = 500;
const EVAL_URL = 'https://github.com/sshikora/crypto-analytics/tree/master/backend/eval/agent';
const LINK = 'text-primary-600 hover:text-primary-700 font-medium';

const EXAMPLES = [
  'Is SOL riskier than ETH right now?',
  'Which coin carries the most risk in the capped minimum-variance portfolio?',
  "What's the chance Bitcoin falls 20% in the next 30 days?",
  "How far is Ethereum's price below its all-time high?",
];

const TOOL_LABELS: Record<string, string> = {
  find_coin: 'Found coin',
  get_price: 'Price',
  get_risk_summary: 'Risk summary',
  get_market_risk: 'Market risk table',
  get_regime: 'Regime model',
  get_scenario: 'Monte Carlo scenarios',
  get_signals: 'Crossover backtest',
  get_portfolios: 'Portfolios',
};

interface ToolCall {
  name: string;
  input: string;
  ok: boolean;
}

interface Answer {
  answer: string;
  complete: boolean;
  toolCalls: ToolCall[];
  remaining: number;
}

// The argument a reader cares about: the coin, the search, the ranking or the portfolio
function describeInput(input: string): string {
  const args = JSON.parse(input) as Record<string, unknown>;
  if (args.coinId) return String(args.coinId);
  if (args.query) return `"${String(args.query)}"`;
  if (args.sortBy) return `${String(args.order)} ${String(args.sortBy)}, top ${String(args.limit)}`;
  if (args.strategy) return String(args.strategy);
  return '';
}

function errorMessage(error: ApolloError): string {
  return error.graphQLErrors[0]?.message ?? 'Something went wrong. Try again in a moment.';
}

const SignInPrompt: React.FC = () => (
  <div className="card space-y-3">
    <p className="text-gray-700">Sign in to ask questions. Each account can ask 20 a day.</p>
    <div className="flex gap-3">
      <Link to="/login?next=/ask" className="btn btn-primary">
        Sign in
      </Link>
      <Link to="/signup" className="btn btn-secondary">
        Create an account
      </Link>
    </div>
  </div>
);

const LookedUp: React.FC<{ calls: ToolCall[] }> = ({ calls }) => (
  <div className="border-t pt-3">
    <h3 className="text-xs font-medium uppercase tracking-wide text-gray-500">Looked up</h3>
    {calls.length === 0 ? (
      <p className="text-sm text-gray-500">No data was needed for this answer.</p>
    ) : (
      <ul className="mt-1 space-y-0.5 text-sm text-gray-600">
        {calls.map((call, i) => (
          <li key={i}>
            <span aria-hidden="true">{call.ok ? '✓' : '✗'}</span>{' '}
            {TOOL_LABELS[call.name] ?? call.name}
            {describeInput(call.input) && <span className="text-gray-500"> · {describeInput(call.input)}</span>}
            {!call.ok && <span className="text-gray-500"> (no data)</span>}
          </li>
        ))}
      </ul>
    )}
  </div>
);

const AskForm: React.FC = () => {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const quota = useQuery(GET_AGENT_QUOTA, { fetchPolicy: 'network-only' });
  const [askAgent, { data, loading, error }] = useMutation<{ askAgent: Answer }>(ASK_AGENT);

  const answer = data?.askAgent;
  const remaining = answer?.remaining ?? quota.data?.agentQuota.remaining;
  const available = quota.data?.agentQuota.available ?? true;

  if (quota.data && !available) {
    return <div className="card text-gray-600">The agent isn't available right now. Please try again later.</div>;
  }

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setAsked(trimmed);
    askAgent({ variables: { question: trimmed } }).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <form
        className="card space-y-3"
        onSubmit={e => {
          e.preventDefault();
          submit(question);
        }}
      >
        <label htmlFor="question" className="block font-medium text-gray-900">
          Your question
        </label>
        <textarea
          id="question"
          className="w-full rounded border border-gray-300 p-2 text-gray-900"
          rows={3}
          maxLength={MAX_LENGTH}
          value={question}
          onChange={e => setQuestion(e.target.value)}
          placeholder="For example, how volatile has Solana been this month?"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">
            {remaining === undefined ? '' : `${remaining} of 20 questions left today`}
          </p>
          <button type="submit" className="btn btn-primary" disabled={loading || !question.trim() || remaining === 0}>
            {loading ? 'Looking it up…' : 'Ask'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map(example => (
            <button
              key={example}
              type="button"
              className="rounded-full border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:border-primary-600"
              disabled={loading || remaining === 0}
              onClick={() => {
                setQuestion(example);
                submit(example);
              }}
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {loading && (
        <div className="card text-gray-600" role="status">
          Looking up the data for “{asked}”. Answers usually take 5 to 20 seconds.
        </div>
      )}

      {error && !loading && (
        <div className="card text-red-600" role="alert">
          {errorMessage(error)}
        </div>
      )}

      {answer && !loading && (
        <section aria-labelledby="answer-heading" className="card space-y-4">
          <h2 id="answer-heading" className="text-sm font-medium text-gray-500">
            {asked}
          </h2>
          <AgentAnswerText text={answer.answer} />
          <LookedUp calls={answer.toolCalls} />
          {answer.toolCalls.some(call => call.ok) && <DataAttribution />}
        </section>
      )}
    </div>
  );
};

export const Ask: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <>
      <SEO
        title="Ask About Crypto Risk | CryptoQuantLab"
        description="Ask a Claude agent about a coin's volatility, Value at Risk, drawdowns, regimes, scenarios or the site's portfolios. It answers only from CryptoQuantLab's data and shows what it looked up."
        keywords="crypto risk questions, AI crypto analysis, Value at Risk, crypto volatility"
        canonicalUrl="/ask"
      />
      <div className="max-w-3xl space-y-6">
        <div className="space-y-3">
          <h1 className="text-3xl font-bold text-gray-900">Ask about crypto risk</h1>
          <p className="text-gray-600">
            Ask about a coin's volatility, Value at Risk, drawdowns, market regime or simulated scenarios, or about the
            site's portfolios. A Claude agent answers using only CryptoQuantLab's own data and lists what it looked up.
            It doesn't give investment advice.
          </p>
          <a href={EVAL_URL} className={`${LINK} text-sm`} target="_blank" rel="noreferrer">
            How the agent is tested →
          </a>
        </div>
        {isLoading ? null : isAuthenticated ? <AskForm /> : <SignInPrompt />}
        <Disclaimer />
      </div>
    </>
  );
};
