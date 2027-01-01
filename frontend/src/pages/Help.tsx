import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SEO } from '../components/SEO';

const LINK = 'text-primary-600 hover:text-primary-700 font-medium';

const ICONS = {
  dashboard:
    'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z',
  markets: 'M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12',
  coin: 'M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z',
  portfolios: 'M11 3.055A9.001 9.001 0 1020.945 13H11V3.055zM20.488 9H15V3.512A9.025 9.025 0 0120.488 9z',
  ask: 'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z',
  research:
    'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  movingAverages:
    'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  alerts:
    'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
  account: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  faq: 'M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
};

const HelpSection = ({ icon, tint, title, children }: { icon: keyof typeof ICONS; tint: string; title: string; children: ReactNode }) => (
  <section className="card">
    <div className="flex items-center gap-3 mb-4">
      <div className={`flex items-center justify-center w-10 h-10 rounded-lg ${tint}`}>
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICONS[icon]} />
        </svg>
      </div>
      <h2 className="text-2xl font-semibold text-gray-800">{title}</h2>
    </div>
    {children}
  </section>
);

const Item = ({ label, children }: { label: string; children: ReactNode }) => (
  <li>
    <span className="font-medium">{label}</span> — {children}
  </li>
);

const Question = ({ question, children }: { question: string; children: ReactNode }) => (
  <div>
    <h3 className="font-semibold text-gray-800">{question}</h3>
    <p className="text-gray-700 text-sm mt-1">{children}</p>
  </div>
);

export const Help = () => {
  return (
    <>
      <SEO
        title="Help | CryptoQuantLab"
        description="How to use CryptoQuantLab: the dashboard, markets, coin risk tabs, your own portfolio's risk, model portfolios, the Ask page, research and alerts."
        canonicalUrl="/help"
      />

      <div className="max-w-4xl mx-auto space-y-6">
        <div className="card">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Help &amp; Getting Started</h1>
          <p className="text-gray-600">
            What each page shows and how to use it. The figures are estimates from past prices, for information only,
            and not investment advice.
          </p>
        </div>

        <HelpSection icon="dashboard" tint="bg-primary-50 text-primary-600" title="Dashboard">
          <p className="text-gray-700 mb-4">
            The{' '}
            <Link to="/" className={LINK}>
              Dashboard
            </Link>{' '}
            is your home screen, showing the coins you care about most.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Customize Coins">Choose which coins appear on your dashboard.</Item>
            <Item label="Drag and drop to reorder">Press and hold a card, then drag it to a new position.</Item>
            <Item label="Unusual today">
              Lists your dashboard coins that changed in the last nightly run: a loss beyond the coin&apos;s one-day 95%
              VaR, a close on the other side of its 200-day average, or volatility moving into or out of the top third
              of its past year. Each links to the coin&apos;s Risk tab.
            </Item>
            <Item label="Auto-refresh">Prices update every 60 seconds.</Item>
          </ul>
          <p className="text-sm text-gray-500 mt-3">
            Your coin selection and layout are saved to your account when you&apos;re signed in.
          </p>
        </HelpSection>

        <HelpSection icon="markets" tint="bg-green-50 text-green-600" title="Markets">
          <p className="text-gray-700 mb-4">
            The{' '}
            <Link to="/markets" className={LINK}>
              Markets
            </Link>{' '}
            page lists the 100 largest coins by market capitalization.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Price, 24h change, market cap and volume">Live from CoinGecko.</Item>
            <Item label="Risk columns">
              30-day volatility, drawdown from the one-year high, one-day 95% Value at Risk, and the trend and
              volatility regime, from the nightly models.
            </Item>
            <Item label="Sort and open">Sort by any column of numbers, and click a row to open that coin&apos;s page.</Item>
          </ul>
        </HelpSection>

        <HelpSection icon="coin" tint="bg-blue-50 text-blue-600" title="Coin pages">
          <p className="text-gray-700 mb-4">Every coin has a page with four tabs.</p>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Overview">
              The price chart, moving averages, market statistics and supply. The time range buttons switch between
              24H, 7D, 1M, 1Y and All. Signed-in users set alerts for the coin here.
            </Item>
            <Item label="Risk">
              Realized and forecast volatility, GARCH(1,1) with its diagnostics, one-day Value at Risk and expected
              shortfall by four methods with backtests, drawdowns, beta to Bitcoin, and the coin&apos;s regime.
            </Item>
            <Item label="Signals">
              Moving-average crossovers backtested walk-forward after trading costs, compared with simply holding the
              coin, with a test of whether the timing helped.
            </Item>
            <Item label="Scenario">
              10,000 simulated price paths for the next 7 to 90 days from three models, with the range of outcomes,
              VaR over the horizon and the chance of a drawdown.
            </Item>
          </ul>
          <p className="text-sm text-gray-500 mt-3">
            The{' '}
            <Link to="/methodology" className="text-primary-600 hover:text-primary-700">
              Methodology
            </Link>{' '}
            page explains every figure on these tabs.
          </p>
        </HelpSection>

        <HelpSection icon="portfolios" tint="bg-cyan-50 text-cyan-600" title="My portfolio">
          <p className="text-gray-700 mb-4">
            On{' '}
            <Link to="/portfolio" className={LINK}>
              My portfolio
            </Link>{' '}
            signed-in users enter what they hold and see its risk, measured with the same models as the coin pages.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Enter your coins">
              Add up to 30 of the coins the nightly models cover, with the quantity of each, then press Save. Or choose
              Import from CSV and paste or upload one line per coin, such as <code>BTC,0.5</code>; you see how each line
              was read before anything changes.
            </Item>
            <Item label="Value and Value at Risk">
              The value at the last daily close, and the one-day 95% VaR and expected shortfall in dollars, beside the
              same amount held in Bitcoin.
            </Item>
            <Item label="Where the risk comes from">
              Each coin&apos;s weight against its share of the risk, how your coins move together, and whether the VaR
              has held up over the past months.
            </Item>
            <Item label="Private">
              Your holdings are visible only to you, and Delete my holdings removes them.
            </Item>
          </ul>
        </HelpSection>

        <HelpSection icon="portfolios" tint="bg-teal-50 text-teal-600" title="Model portfolios">
          <p className="text-gray-700 mb-4">
            The{' '}
            <Link to="/portfolios" className={LINK}>
              Model portfolios
            </Link>{' '}
            page shows four ways to hold the 20 largest coins, rebuilt every night from the last 90 days of returns:
            by market cap, minimum variance with each coin capped at 20%, risk parity, and the highest Sharpe ratio on
            the efficient frontier.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Holdings and risk shares">
              What each portfolio holds and how much of its risk each coin carries, which can differ a lot from its
              weight.
            </Item>
            <Item label="Forecast volatility">Each portfolio&apos;s expected annualized volatility.</Item>
          </ul>
          <p className="text-sm text-gray-500 mt-3">
            These are model portfolios to compare approaches, not recommendations.
          </p>
        </HelpSection>

        <HelpSection icon="ask" tint="bg-orange-50 text-orange-600" title="Ask">
          <p className="text-gray-700 mb-4">
            On the{' '}
            <Link to="/ask" className={LINK}>
              Ask
            </Link>{' '}
            page you can ask about a coin&apos;s volatility, Value at Risk, drawdowns, regime or scenarios, or about the
            model portfolios. An AI agent answers from CryptoQuantLab&apos;s own data and lists what it looked up.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Sign in required">Each account can ask 20 questions a day.</Item>
            <Item label="No advice">It explains the figures and doesn&apos;t say what to buy or sell.</Item>
          </ul>
        </HelpSection>

        <HelpSection icon="research" tint="bg-pink-50 text-pink-600" title="Methodology and Research">
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Methodology">
              <Link to="/methodology" className="text-primary-600 hover:text-primary-700">
                Each model&apos;s
              </Link>{' '}
              formulas, assumptions and references, how it is checked against an independent Python implementation, and
              today&apos;s numbers for Bitcoin.
            </Item>
            <Item label="Research">
              <Link to="/research" className="text-primary-600 hover:text-primary-700">
                Studies
              </Link>{' '}
              of what holds up out of sample: whether moving-average crossovers time the market, whether VaR passes its
              backtests, and why a minimum-variance portfolio needs a weight cap.
            </Item>
          </ul>
        </HelpSection>

        <HelpSection icon="movingAverages" tint="bg-purple-50 text-purple-600" title="Understanding Moving Averages">
          <p className="text-gray-700 mb-4">
            A moving average (MA) smooths out price data over a given period to help identify the direction of a trend.
          </p>
          <div className="bg-gray-50 rounded-lg p-4 mb-4">
            <h3 className="font-semibold text-gray-800 mb-2">Common Periods</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-gray-700">
              <div><span className="font-medium">7-day MA</span> — Short-term trend</div>
              <div><span className="font-medium">21-day MA</span> — Short/medium-term trend</div>
              <div><span className="font-medium">50-day MA</span> — Medium-term trend</div>
              <div><span className="font-medium">100-day MA</span> — Medium/long-term trend</div>
              <div><span className="font-medium">200-day MA</span> — Long-term trend</div>
            </div>
          </div>
          <div className="bg-gray-50 rounded-lg p-4">
            <h3 className="font-semibold text-gray-800 mb-2">Crossover Signals</h3>
            <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
              <li>
                <span className="font-medium text-green-600">Bullish crossover</span> — A shorter MA crosses above a
                longer MA.
              </li>
              <li>
                <span className="font-medium text-red-600">Bearish crossover</span> — A shorter MA crosses below a
                longer MA.
              </li>
              <li>
                <span className="font-medium">Price above/below MA</span> — The price crosses above or below a single
                moving average.
              </li>
            </ul>
            <p className="text-sm text-gray-600 mt-3">
              Each coin&apos;s Signals tab tests whether these crossovers would actually have beaten holding it. On most
              coins they haven&apos;t, as the{' '}
              <Link to="/research/moving-average-crossovers" className="text-primary-600 hover:text-primary-700">
                crossover study
              </Link>{' '}
              explains.
            </p>
          </div>
        </HelpSection>

        <HelpSection icon="alerts" tint="bg-yellow-50 text-yellow-600" title="Alerts">
          <p className="text-gray-700 mb-4">
            Signed-in users can be alerted about a coin in the app, by email, or both.
          </p>

          <h3 className="font-semibold text-gray-800 mb-2">Setting up an alert</h3>
          <ol className="list-decimal pl-6 space-y-2 text-gray-700 mb-4">
            <li>Open a coin&apos;s page and stay on the Overview tab.</li>
            <li>
              In the <span className="font-medium">Alerts</span> section, click{' '}
              <span className="font-medium">Add Alert</span>.
            </li>
            <li>
              Choose the type:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <Item label="MA Crossover">two moving averages crossing, bullish, bearish or both.</Item>
                <Item label="Price vs MA">the price crossing one moving average, such as the 200-day.</Item>
                <Item label="Risk changes">
                  the nightly risk models flagging a loss beyond the one-day 95% VaR, or volatility moving into or out
                  of the top third of the past year. Choose which changes to report. These cover the coins in the
                  nightly models, with one risk alert per coin.
                </Item>
              </ul>
            </li>
            <li>Choose in-app notification, email notification, or both.</li>
          </ol>

          <h3 className="font-semibold text-gray-800 mb-2">Viewing and managing alerts</h3>
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Bell icon">
              Opens the notification center with your recent alerts; its badge counts the unread ones.
            </Item>
            <Item label="Pop-ups">New alerts also appear briefly in the corner of the screen.</Item>
            <Item label="On each coin's page">Turn alerts on or off, or delete them.</Item>
            <Item label="Email">
              Each alert emails at most once a day, to the verified address you sign in with.
            </Item>
          </ul>
        </HelpSection>

        <HelpSection icon="account" tint="bg-indigo-50 text-indigo-600" title="Account & Preferences">
          <ul className="list-disc pl-6 space-y-2 text-gray-700">
            <Item label="Sign up">
              A free account with your email unlocks alerts, My portfolio, the Ask page and a dashboard saved to your
              account.
            </Item>
            <Item label="Forgot password">Reset it with a code emailed to you, from the sign-in page.</Item>
            <Item label="Chart preferences">
              On the moving average chart, choose the default, colorblind or grayscale colors and which moving averages
              show by default.
            </Item>
          </ul>
        </HelpSection>

        <HelpSection icon="faq" tint="bg-gray-100 text-gray-600" title="Frequently Asked Questions">
          <div className="space-y-4">
            <Question question="Where does the data come from?">
              All market data is powered by{' '}
              <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="text-primary-600 hover:text-primary-700">
                CoinGecko
              </a>
              . Prices on the dashboard and coin pages come live from its API, and the risk figures, research and
              portfolios are computed from its daily closing prices.
            </Question>
            <Question question="How often is data updated?">
              Dashboard prices refresh every 60 seconds. The risk models, scenarios, signals and portfolios are
              recomputed every night from the latest daily closes, starting at 01:00 UTC. Alerts are checked
              every 5 minutes.
            </Question>
            <Question question="Do I need an account?">
              No. Everything except alerts, My portfolio, the Ask page and a saved dashboard works without one.
            </Question>
            <Question question="How many alerts can I set?">
              Several moving-average alerts per coin, and one risk change alert per coin, which can report any of the
              changes.
            </Question>
            <Question question="Is it investment advice?">
              No. The figures describe past prices and what the models estimate from them, and the models can be wrong.
            </Question>
            <Question question="Is it free?">Yes, CryptoQuantLab is free to use.</Question>
          </div>
        </HelpSection>

        <section className="card">
          <p className="text-gray-700">
            Still have questions? Reach out to us at{' '}
            <a href="mailto:support@cryptoquantlab.com" className={LINK}>
              support@cryptoquantlab.com
            </a>
            .
          </p>
        </section>
      </div>
    </>
  );
};
