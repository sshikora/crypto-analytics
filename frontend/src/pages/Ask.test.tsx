import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { ApolloError, useMutation, useQuery } from '@apollo/client';
import { GraphQLError } from 'graphql';
import { Ask } from './Ask';
import { useAuth } from '../context/AuthContext';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@apollo/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client')>()),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

const signedIn = { isAuthenticated: true, isLoading: false };
const signedOut = { isAuthenticated: false, isLoading: false };
const askAgent = vi.fn(() => Promise.resolve());

function mockQuota(available = true, remaining = 18) {
  vi.mocked(useQuery).mockReturnValue({ data: { agentQuota: { available, limit: 20, remaining } } } as never);
}

function mockMutation(state: Record<string, unknown> = {}) {
  vi.mocked(useMutation).mockReturnValue([askAgent, { loading: false, ...state }] as never);
}

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <Ask />
      </MemoryRouter>
    </HelmetProvider>
  );
}

describe('Ask', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue(signedIn as never);
    mockQuota();
    mockMutation();
  });

  it('asks a signed-out visitor to sign in and come back here', () => {
    vi.mocked(useAuth).mockReturnValue(signedOut as never);
    renderPage();

    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=/ask');
    expect(screen.queryByLabelText('Your question')).not.toBeInTheDocument();
  });

  it('sends the question and shows how many are left today', () => {
    renderPage();

    expect(screen.getByText('18 of 20 questions left today')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your question'), { target: { value: '  How volatile is SOL?  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(askAgent).toHaveBeenCalledWith({ variables: { question: 'How volatile is SOL?' } });
  });

  it('asks an example question in one click', () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Is SOL riskier than ETH right now?' }));

    expect(askAgent).toHaveBeenCalledWith({ variables: { question: 'Is SOL riskier than ETH right now?' } });
  });

  it('shows the answer with what the agent looked up', () => {
    mockMutation({
      data: {
        askAgent: {
          answer: '**SOL** is more volatile.\n\n- 30-day volatility 90.77%',
          complete: true,
          toolCalls: [
            { name: 'find_coin', input: '{"query":"SOL"}', ok: true },
            { name: 'get_price', input: '{"coinId":"solana"}', ok: true },
            { name: 'get_risk_summary', input: '{"coinId":"solana"}', ok: true },
            { name: 'get_regime', input: '{"coinId":"open-usd"}', ok: false },
          ],
          remaining: 17,
        },
      },
    });
    renderPage();

    expect(screen.getByText('SOL').tagName).toBe('STRONG');
    expect(screen.getByText('17 of 20 questions left today')).toBeInTheDocument();
    expect(screen.getByText(/Risk summary/)).toHaveTextContent('Risk summary · solana');
    expect(screen.getByText(/Found coin/)).toHaveTextContent('Found coin · "SOL"');
    expect(screen.getByText(/Regime model/)).toHaveTextContent('(no data)');
    expect(screen.getByText(/^Price/)).toHaveTextContent('Price · solana');
    expect(screen.getByRole('link', { name: 'CoinGecko' })).toHaveAttribute('href', 'https://www.coingecko.com');
  });

  it('shows the server message when the daily limit is reached, and disables asking at zero', () => {
    mockQuota(true, 0);
    mockMutation({
      error: new ApolloError({
        graphQLErrors: [new GraphQLError("You've asked 20 questions today. The limit resets at midnight UTC.")],
      }),
    });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent("You've asked 20 questions today");
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
  });

  it('says so when the agent is switched off', () => {
    mockQuota(false, 20);
    renderPage();

    expect(screen.getByText(/isn't available right now/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Your question')).not.toBeInTheDocument();
  });
});
