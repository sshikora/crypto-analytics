import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@apollo/client';
import { Formula } from '../components/Formula';
import { Disclaimer } from '../components/Disclaimer';
import { SEO } from '../components/SEO';
import { GET_REGIME_MODEL, GET_RISK_SUMMARY, GET_SCENARIO_TAIL_RISK, GET_SIGNALS_EVIDENCE } from '../services/queries';
import { track } from '../services/analytics';
import { RegimeModel, RiskSummary, Scenario, SignalSummary } from '../types/crypto';

const SOURCE = 'https://github.com/sshikora/crypto-analytics/blob/master';

const SECTIONS = [
  { id: 'data', title: 'Data and conventions' },
  { id: 'realized-volatility', title: 'Realized volatility' },
  { id: 'har-rv', title: 'HAR-RV forecast' },
  { id: 'garch', title: 'GARCH(1,1) and diagnostics' },
  { id: 'value-at-risk', title: 'Value at Risk and expected shortfall' },
  { id: 'backtesting', title: 'VaR backtesting' },
  { id: 'monte-carlo', title: 'Monte Carlo scenarios' },
  { id: 'signal-backtests', title: 'Signal backtests' },
  { id: 'performance', title: 'Return, drawdown and beta' },
  { id: 'regime', title: 'Regime' },
  { id: 'hidden-markov', title: 'Hidden Markov model' },
  { id: 'portfolios', title: 'Portfolio construction' },
  { id: 'validation', title: 'How the models are validated' },
  { id: 'references', title: 'References' },
] as const;

function Section({ id, title, code, children }: { id: string; title: string; code?: string[]; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-24 space-y-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
      {code && (
        <p className="text-xs text-gray-500">
          Source:{' '}
          {code.map((path, i) => (
            <span key={path}>
              {i > 0 && ', '}
              <a href={`${SOURCE}/${path}`} className="text-primary-600 hover:text-primary-700 font-mono">
                {path.split('/').pop()}
              </a>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function Live({ summary, children }: { summary: RiskSummary | undefined; children: (s: RiskSummary) => React.ReactNode }) {
  if (!summary?.asOf) return null;
  return (
    <div className="rounded-lg bg-gray-50 p-3 text-sm">
      <p className="text-xs font-medium text-gray-500 mb-2">Live on Bitcoin, daily closes up to {summary.asOf}</p>
      {children(summary)}
    </div>
  );
}

const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;
const p3 = (p: number) => (p < 0.001 ? '< 0.001' : p.toFixed(3));
const METHOD_LABELS: Record<string, string> = {
  historical: 'Historical',
  normal: 'Normal',
  studentT: 'Student-t',
  filteredHistorical: 'GARCH-filtered',
  garchBootstrap: 'GARCH bootstrap',
};

// Top-20 backtest averages from validation/data/portfolio_backtest_summary.csv and _periods.csv; the test checks them
const PORTFOLIO_BACKTEST = [
  ['Minimum variance, uncapped (three covariance estimates)', '21.2–21.5%', '2.0–3.6', '1.5–3.1×'],
  ['Minimum variance, 20% cap per coin', '27.5%', '6.1', '1.7×'],
  ['Risk parity', '35.2%', '13.2', '1.7×'],
  ['Cap-weighted', '40.1%', '2.0', '1.6×'],
  ['Equal weight', '46.2%', '20', '1.7×'],
  ['Highest Sharpe on the frontier', '54.1%', '3.1', '1.4×'],
];

export default function Methodology() {
  const location = useLocation();
  const { data } = useQuery(GET_RISK_SUMMARY, { variables: { coinId: 'bitcoin' } });
  const btc: RiskSummary | undefined = data?.riskSummary;
  const { data: regimeData } = useQuery(GET_REGIME_MODEL, { variables: { coinId: 'bitcoin' } });
  const btcRegime: RegimeModel | undefined = regimeData?.regimeModel ?? undefined;
  const { data: scenarioData } = useQuery(GET_SCENARIO_TAIL_RISK, { variables: { coinId: 'bitcoin' } });
  const btcScenario: Scenario | undefined = scenarioData?.scenario ?? undefined;
  const { data: signalsData } = useQuery(GET_SIGNALS_EVIDENCE, { variables: { coinId: 'bitcoin' } });
  const btcSignals: SignalSummary | undefined = signalsData?.signals ?? undefined;

  useEffect(() => {
    track('view_methodology', { section: location.hash.slice(1) || 'top' });
  }, [location.hash]);

  // The live panels arrive after the first render and push later sections down, so scroll again once they load
  const liveLoaded = [btc, btcRegime, btcScenario, btcSignals].filter(Boolean).length;
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [location.hash, liveLoaded]);

  return (
    <>
      <SEO
        title="Methodology | CryptoQuantLab"
        description="How CryptoQuantLab estimates volatility, GARCH, Value at Risk, expected shortfall and drawdowns, and how each model is validated against an independent Python reference."
        canonicalUrl="/methodology"
      />
      <div className="lg:grid lg:grid-cols-[14rem_1fr] lg:gap-8">
        <nav aria-label="Methodology sections" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 text-sm">
            {SECTIONS.map(s => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-gray-600 hover:text-primary-600">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-6 min-w-0">
          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-gray-900">Methodology</h1>
            <p className="text-gray-600">
              How each number on the Risk, Signals and Scenario tabs is estimated, what it assumes, and how it is checked, and the
              portfolio models being built for a portfolio page. The tabs' models run nightly on stored daily closes, and every
              model is validated against an independent Python implementation.
            </p>
            <Disclaimer />
          </div>

          <Section id="data" title="Data and conventions" code={['backend/src/models/returns.ts']}>
            <p>
              Prices are{' '}
              <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="text-primary-600 hover:text-primary-700">
                CoinGecko
              </a>
              's daily snapshots at 00:00 UTC for the 100 largest coins by market cap, stored as they arrive. Models use the last 365 days. Log returns are used for volatility models and simple returns for
              losses, since a position's dollar loss is exactly its simple return times its size.
            </p>
            <Formula tex="r_t = \ln\frac{P_t}{P_{t-1}}, \qquad R_t = \frac{P_t}{P_{t-1}} - 1" />
            <p>
              Volatilities are annualized with the number of observations per year implied by the spacing of the data
              (about 365 for daily closes, since crypto trades every day), and shown in percent.
            </p>
            <Formula tex="\sigma_{\text{annual}} = \sigma_{\text{daily}} \sqrt{N}, \qquad N = \frac{365.25 \cdot (n - 1)}{(t_n - t_1)\ \text{in days}}" />
            <p>
              Moments use the sample standard deviation and the bias-adjusted skewness <Formula inline tex="G_1" /> and
              excess kurtosis <Formula inline tex="G_2" />, the defaults in pandas and scipy.
            </p>
          </Section>

          <Section id="realized-volatility" title="Realized volatility" code={['backend/src/models/realizedVolatility.ts']}>
            <p>Close-to-close volatility over a window of <Formula inline tex="w" /> returns (7, 30 and 90 days):</p>
            <Formula tex="\hat\sigma_w = \sqrt{\frac{1}{w-1}\sum_{i=t-w+1}^{t}\left(r_i - \bar r\right)^2}" />
            <p>
              RiskMetrics EWMA with decay <Formula inline tex="\lambda = 0.94" />, zero mean, normalised by the sum of the
              weights so the earliest estimates need no arbitrary starting value:
            </p>
            <Formula tex="\hat\sigma_t^2 = \frac{\sum_{i \ge 0} \lambda^i r_{t-i}^2}{\sum_{i \ge 0} \lambda^i}" />
            <p className="text-sm text-gray-600">
              The last 30 days carry <Formula inline tex="1 - 0.94^{30} \approx 84\%" /> of the weight. Range-based
              estimators (Parkinson, Garman-Klass) need daily highs and lows, which the current data source does not
              provide.
            </p>
            <Live summary={btc}>
              {s => (
                <p>
                  {s.realizedVolatility.map(v => `${v.windowDays}-day ${v.annualizedVolatility?.toFixed(1) ?? '—'}%`).join(' · ')} ·
                  EWMA {s.ewmaVolatility?.toFixed(1)}%
                </p>
              )}
            </Live>
          </Section>

          <Section id="har-rv" title="HAR-RV forecast" code={['backend/src/models/har.ts', 'backend/src/models/linearRegression.ts']}>
            <p>
              The heterogeneous autoregressive model of Corsi (2009) forecasts tomorrow's variance from daily, weekly and
              monthly averages of past variance. Without intraday prices, each day's squared log return stands in for its
              realized variance, and crypto's seven-day week gives 7 and 30-day components instead of 5 and 22:
            </p>
            <Formula tex="RV_{t+1} = \beta_0 + \beta_d RV_t + \beta_w \frac{1}{7}\sum_{i=0}^{6} RV_{t-i} + \beta_m \frac{1}{30}\sum_{i=0}^{29} RV_{t-i} + \varepsilon_{t+1}, \qquad RV_t = r_t^2" />
            <p>
              Coefficients are estimated by ordinary least squares, solved by Householder QR rather than the normal
              equations. Multi-day forecasts feed each day's forecast back in; a horizon's volatility is the square root of
              the average daily variance forecast. Squared daily returns are a noisy proxy, so low R² is expected.
            </p>
            <Live summary={btc}>
              {s =>
                s.volatilityForecast && (
                  <p>
                    β<sub>d</sub> {s.volatilityForecast.coefficients.daily.toFixed(3)} · β<sub>w</sub>{' '}
                    {s.volatilityForecast.coefficients.weekly.toFixed(3)} · β<sub>m</sub>{' '}
                    {s.volatilityForecast.coefficients.monthly.toFixed(3)} · R² {s.volatilityForecast.rSquared.toFixed(3)} ·
                    forecast {s.volatilityForecast.horizons.map(h => `${h.days}d ${h.annualizedVolatility.toFixed(1)}%`).join(', ')}
                  </p>
                )
              }
            </Live>
          </Section>

          <Section id="garch" title="GARCH(1,1) and diagnostics" code={['backend/src/models/garch.ts', 'backend/src/models/garchDiagnostics.ts']}>
            <p>
              Bollerslev's (1986) GARCH(1,1) on log returns demeaned by their sample mean, with Gaussian errors. The
              initial variance <Formula inline tex="h_0" /> is the sample variance and the first term is left out of the
              likelihood:
            </p>
            <Formula tex="\varepsilon_t = r_t - \bar r, \qquad h_t = \omega + \alpha\,\varepsilon_{t-1}^2 + \beta\, h_{t-1}" />
            <Formula tex="\ln L = -\frac{1}{2}\sum_{t=1}^{n-1}\left(\ln 2\pi + \ln h_t + \frac{\varepsilon_t^2}{h_t}\right)" />
            <p>
              Parameters are estimated by maximum likelihood with Nelder-Mead on <Formula inline tex="(\ln\omega, \ln\alpha, \ln\beta)" />,
              which keeps them positive, constrained to <Formula inline tex="\alpha + \beta < 1" />. Forecasts start
              from the one-step-ahead variance and decay to the long-run level:
            </p>
            <Formula tex="h_{T+k} = \bar\sigma^2 + (\alpha+\beta)^{k-1}\left(h_{T+1} - \bar\sigma^2\right), \qquad \bar\sigma^2 = \frac{\omega}{1 - \alpha - \beta}, \qquad t_{1/2} = \frac{\ln 0.5}{\ln(\alpha+\beta)}" />
            <p>
              Diagnostics use the standardized residuals <Formula inline tex="z_t = \varepsilon_t / \sqrt{h_t}" />. AIC and BIC
              count four parameters (the mean, ω, α, β). The Ljung-Box statistic at 10 lags tests for autocorrelation left in{' '}
              <Formula inline tex="z_t" /> and, applied to <Formula inline tex="z_t^2" />, for volatility clustering the
              model missed:
            </p>
            <Formula tex="Q = n(n+2)\sum_{k=1}^{10}\frac{\hat\rho_k^2}{n-k} \sim \chi^2_{10}, \qquad \text{AIC} = 2k - 2\ln L, \qquad \text{BIC} = k\ln n - 2\ln L" />
            <Live summary={btc}>
              {s =>
                s.garch && (
                  <p>
                    α {s.garch.alpha.toFixed(4)} · β {s.garch.beta.toFixed(4)} · persistence {s.garch.persistence.toFixed(4)} ·
                    half-life {s.garch.halfLifeDays.toFixed(1)} days · log L {s.garch.logLikelihood.toFixed(1)} · AIC{' '}
                    {s.garch.aic.toFixed(1)} · Ljung-Box p {p3(s.garch.ljungBoxResiduals.pValue)} (z),{' '}
                    {p3(s.garch.ljungBoxSquaredResiduals.pValue)} (z²) · excess kurtosis of z{' '}
                    {s.garch.standardizedExcessKurtosis.toFixed(2)}
                  </p>
                )
              }
            </Live>
          </Section>

          <Section id="value-at-risk" title="Value at Risk and expected shortfall" code={['backend/src/models/valueAtRisk.ts']}>
            <p>
              One-day VaR is the loss exceeded with probability <Formula inline tex="\alpha = 1 - c" /> (5% or 1%); expected
              shortfall is the average loss beyond it. Both are fractions of the position, estimated from the last 180
              simple returns by four methods:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Historical simulation:</strong> the empirical quantile, interpolated linearly as numpy does.
                <Formula tex="\text{VaR} = -\hat Q_\alpha(R), \qquad \text{ES} = -\mathbb{E}\left[R \mid R \le \hat Q_\alpha(R)\right]" />
              </li>
              <li>
                <strong>Normal:</strong> sample mean and standard deviation.
                <Formula tex="\text{VaR} = -(\mu + \sigma z_\alpha), \qquad \text{ES} = -\left(\mu - \sigma\,\frac{\varphi(z_\alpha)}{\alpha}\right)" />
              </li>
              <li>
                <strong>Student-t:</strong> location, scale and degrees of freedom by maximum likelihood, with{' '}
                <Formula inline tex="\nu > 2" /> so the variance is finite.
                <Formula tex="\text{VaR} = -(\mu + s\,q), \qquad \text{ES} = -\left(\mu - s\,\frac{f_\nu(q)}{\alpha}\cdot\frac{\nu + q^2}{\nu - 1}\right), \qquad q = t_\nu^{-1}(\alpha)" />
              </li>
              <li>
                <strong>GARCH-filtered historical simulation</strong> (Barone-Adesi, Giannopoulos and Vosper, 1999): a
                GARCH(1,1) on the window's log returns sets tomorrow's volatility, and the window's standardized residuals
                set the shape of a bad day.
                <Formula tex="\text{VaR} = 1 - e^{\,\mu + \sigma_{T+1}\hat Q_\alpha(z)}, \qquad \text{ES} = \mathbb{E}\left[1 - e^{\,\mu + \sigma_{T+1} z} \mid z \le \hat Q_\alpha(z)\right]" />
              </li>
            </ul>
            <p className="text-sm text-gray-600">
              The normal and Student-t quantiles, densities and distribution functions are implemented in TypeScript
              (Lanczos log-gamma, continued-fraction incomplete gamma and beta functions, Acklam's normal quantile refined
              by a Halley step) and match scipy to within <Formula inline tex="1.3 \times 10^{-13}" />.
            </p>
          </Section>

          <Section id="backtesting" title="VaR backtesting" code={['backend/src/models/varBacktest.ts', 'backend/src/models/distributions.ts']}>
            <p>
              Each method is backtested out of sample: every day's VaR is estimated from only the 180 returns before it,
              and an exception is a day whose loss exceeds it. With <Formula inline tex="x" /> exceptions in{' '}
              <Formula inline tex="n" /> days, Kupiec (1995) tests whether the exception rate matches α:
            </p>
            <Formula tex="LR_{uc} = -2\ln\left[(1-\alpha)^{n-x}\alpha^{x}\right] + 2\ln\left[\left(1-\tfrac{x}{n}\right)^{n-x}\left(\tfrac{x}{n}\right)^{x}\right] \sim \chi^2_1" />
            <p>
              Christoffersen (1998) tests whether an exception makes another one tomorrow more likely, from the counts{' '}
              <Formula inline tex="n_{ij}" /> of days in state <Formula inline tex="j" /> after a day in state{' '}
              <Formula inline tex="i" />, and the two combine into a test of conditional coverage:
            </p>
            <Formula tex="LR_{ind} = -2\ln\frac{(1-\pi)^{n_{00}+n_{10}}\pi^{n_{01}+n_{11}}}{(1-\pi_0)^{n_{00}}\pi_0^{n_{01}}(1-\pi_1)^{n_{10}}\pi_1^{n_{11}}} \sim \chi^2_1, \qquad LR_{cc} = LR_{uc} + LR_{ind} \sim \chi^2_2" />
            <p>
              A method passes when both the Kupiec and conditional coverage p-values are at least 0.05. With about 185 test
              days, fewer than two exceptions are expected at 99%, so the 99% backtest only catches large errors.
            </p>
            <Live summary={btc}>
              {s =>
                s.valueAtRisk && (
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500">
                          <th className="pr-4 py-1 font-medium">Method</th>
                          <th className="pr-4 py-1 font-medium">Level</th>
                          <th className="pr-4 py-1 font-medium text-right">VaR</th>
                          <th className="pr-4 py-1 font-medium text-right">ES</th>
                          <th className="pr-4 py-1 font-medium text-right">Exceptions</th>
                          <th className="pr-4 py-1 font-medium text-right">Kupiec p</th>
                          <th className="py-1 font-medium text-right">Coverage p</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.valueAtRisk.levels.flatMap(level =>
                          level.methods.map(m => (
                            <tr key={`${level.confidence}-${m.method}`} className="border-t border-gray-200">
                              <td className="pr-4 py-1">{METHOD_LABELS[m.method]}</td>
                              <td className="pr-4 py-1">{Math.round(level.confidence * 100)}%</td>
                              <td className="pr-4 py-1 text-right">{pct(m.valueAtRisk)}</td>
                              <td className="pr-4 py-1 text-right">{pct(m.expectedShortfall)}</td>
                              <td className="pr-4 py-1 text-right">
                                {m.backtest.exceptions} / {m.backtest.days}
                              </td>
                              <td className="pr-4 py-1 text-right">{p3(m.backtest.kupiecPValue)}</td>
                              <td className="py-1 text-right">{p3(m.backtest.conditionalCoveragePValue)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )
              }
            </Live>
          </Section>

          <Section
            id="monte-carlo"
            title="Monte Carlo scenarios"
            code={['backend/src/models/monteCarlo.ts', 'backend/src/models/random.ts', 'backend/src/services/scenarioService.ts']}
          >
            <p>
              The Scenario tab simulates 10,000 paths of daily log returns, 90 days long, from each of three models fitted to
              the last 180 returns. The fan, VaR, expected shortfall and drawdown chances at 7, 30 and 90 days all come from
              the same paths. Simulating takes about a second per coin, so the nightly job does it and the API serves the
              stored result.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Normal</strong> (geometric Brownian motion), with the window's standard deviation:
                <Formula tex="r_t = \sigma z_t, \qquad z_t \sim N(0, 1)" />
              </li>
              <li>
                <strong>Student-t</strong>, with the scale and degrees of freedom fitted by maximum likelihood, drawn as a
                normal over the root of a gamma:
                <Formula tex="r_t = s\, z_t \sqrt{\nu / (2 g_t)}, \qquad g_t \sim \Gamma(\nu / 2, 1)" />
              </li>
              <li>
                <strong>GARCH bootstrap</strong> (filtered historical simulation): volatility starts at the GARCH(1,1)
                forecast for tomorrow and reacts to each simulated day, and each shock is one of the window's standardized
                residuals <Formula inline tex="\hat z" />, drawn at random.
                <Formula tex="r_t = \sqrt{h_t}\, \hat z_{k_t}, \qquad h_{t+1} = \omega + \alpha r_t^2 + \beta h_t" />
              </li>
            </ul>
            <p>
              A position is worth <Formula inline tex="V_t = V_0 \exp(r_1 + \dots + r_t)" />. VaR and expected shortfall at
              horizon <Formula inline tex="T" /> are the historical-simulation formulas applied to the 10,000 values of{' '}
              <Formula inline tex="V_T / V_0 - 1" />, and a path's drawdown is its largest fall from a running peak that
              starts at today's value:
            </p>
            <Formula tex="D_T = \max_{t \le T} \left(1 - \frac{V_t}{\max_{s \le t} V_s}\right), \qquad V_0 \text{ included}" />
            <p>
              <strong>No drift.</strong> The paths have mean log return zero, so they are centred on today's price. A past
              window's average return is a poor guide to the next one, and over 90 days it would dominate the fan; setting
              it to zero changed the out-of-sample exception rates below by under a percentage point.
            </p>
            <p>
              <strong>Random numbers.</strong> numpy's SFC64 generator is reimplemented in TypeScript, with Box-Muller normals
              and Marsaglia-Tsang gammas, so the Python reference produces the same draws from the same seed. The seed is
              fixed, so the same prices always give the same scenario.
            </p>
            <p>
              <strong>Out of sample.</strong> Each model was fitted to a coin's previous 180 returns and simulated 10 days
              ahead, on non-overlapping periods, for the 83 coins with daily volatility of at least 0.5% (1,467 forecasts
              per model):
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="pr-4 py-1 font-medium">10-day VaR</th>
                    <th className="pr-4 py-1 font-medium">Losses beyond 95% VaR (5% expected)</th>
                    <th className="py-1 font-medium">Beyond 99% VaR (1% expected)</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['GARCH bootstrap', '3.7%', '0.61%'],
                    ['Normal', '2.9%', '0.41%'],
                    ['Student-t', '2.0%', '0.14%'],
                  ].map(([name, at95, at99]) => (
                    <tr key={name} className="border-t border-gray-100">
                      <td className="pr-4 py-1">{name}</td>
                      <td className="pr-4 py-1">{at95}</td>
                      <td className="py-1">{at99}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Every model overstated the risk over those six months, the GARCH bootstrap least, which is why it is the
              default. About half the exceptions came in two market-wide falls, so the test has roughly 18 independent
              periods. The 30 and 90-day horizons have not been backtested; a year of prices holds too few independent
              90-day periods.
            </p>
            <p className="text-sm text-gray-600">
              Limits: one coin at a time, so a portfolio needs correlated paths first; the parameters are treated as known,
              though a 180-day window estimates them with error; and the bootstrap cannot draw a shock larger than the
              window's largest standardized return, only a larger variance.
            </p>
            {btcScenario && (
              <div className="rounded-lg bg-gray-50 p-3 text-sm">
                <p className="text-xs font-medium text-gray-500 mb-2">Live on Bitcoin, daily closes up to {btcScenario.asOf}</p>
                <p>
                  30-day 95% VaR:{' '}
                  {btcScenario.models
                    .map(m => {
                      const at95 = m.horizons.find(h => h.days === 30)?.tailRisk[0];
                      return at95 ? `${METHOD_LABELS[m.model] ?? m.model} ${pct(at95.valueAtRisk, 1)}` : null;
                    })
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            )}
          </Section>

          <Section
            id="signal-backtests"
            title="Signal backtests"
            code={['backend/src/models/signals.ts', 'backend/src/models/backtest.ts', 'backend/src/models/sharpeInference.ts', 'backend/src/services/signalService.ts']}
          >
            <p>
              The Signals tab backtests 15 moving-average crossovers on each coin: a short average of 1, 5, 10 or 20 days
              against a long one of 20, 30, 50 or 100. A crossover holds the coin while the short average is above the long
              one and nothing otherwise. Each night the job tests them on the year of stored closes, from the first day the
              100-day average exists.
            </p>
            <p>
              <strong>Costs.</strong> Trades happen at the close and pay a fraction <Formula inline tex="c" /> of the amount
              traded, 0.15% for fee plus slippage:
            </p>
            <Formula tex="r^{net}_{t+1} = w_t R_{t+1} - c\, |w_t - w_{t-1}|, \qquad w_t \in \{0, 1\}" />
            <p>
              <strong>Walk-forward.</strong> Every 30 days the crossover with the highest Sharpe ratio over the previous 120
              days is chosen and followed for the next 30. Every day reported was unseen when its crossover was picked, and
              switching crossovers pays its trading cost. A round trip runs from the day a position opens to the day it
              closes and pays both costs.
            </p>
            <p>
              <strong>Probabilistic Sharpe ratio</strong> (Bailey and López de Prado, 2012): the probability that the true
              Sharpe ratio exceeds a benchmark, allowing for skewness and fat tails, with per-day Sharpe ratios:
            </p>
            <Formula tex="PSR(SR^*) = \Phi\left(\frac{(\widehat{SR} - SR^*)\sqrt{T - 1}}{\sqrt{1 - \hat\gamma_3 \widehat{SR} + \tfrac{\hat\gamma_4 - 1}{4}\widehat{SR}^2}}\right)" />
            <p>
              <strong>Deflated Sharpe ratio</strong> (Bailey and López de Prado, 2014): keeping the best of{' '}
              <Formula inline tex="N" /> crossovers flatters it, so the benchmark is the best Sharpe ratio expected from{' '}
              <Formula inline tex="N" /> crossovers with no skill. Similar crossovers are nearly the same strategy, so the 15
              are counted as <Formula inline tex="\hat N" /> independent ones from their average correlation{' '}
              <Formula inline tex="\bar\rho" />, as in the paper's appendix:
            </p>
            <Formula tex="SR_0 = \sqrt{V}\left((1 - \gamma)\,\Phi^{-1}\left(1 - \tfrac1{\hat N}\right) + \gamma\, \Phi^{-1}\left(1 - \tfrac{1}{\hat N e}\right)\right), \qquad \hat N = \bar\rho + (1 - \bar\rho) M" />
            <p>
              <strong>Timing test.</strong> The deflated Sharpe ratio asks whether the Sharpe ratio is above zero, and a
              coin that rose all year passes without any timing. So the job also reruns the whole 15-crossover search 200
              times on the coin's own daily returns in shuffled order, which keeps its trend and spread of daily moves and
              removes any order to time. The p-value is the share of reruns whose best crossover did at least as well, a
              permutation test in the spirit of White's (2000) reality check.
            </p>
            <p>
              <strong>A year on 70 coins.</strong> With daily volatility of at least 0.5% and a full year to November 2026,
              at 0.15% a trade:
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="pr-4 py-1 font-medium">Best of 15 crossovers</th>
                    <th className="pr-4 py-1 font-medium">Coins passing</th>
                    <th className="py-1 font-medium">Passing on shuffled prices with no trend</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Probabilistic Sharpe ratio above 0.95', '8.6%', '11.5%'],
                    ['Deflated Sharpe ratio above 0.95, 15 trials', '5.7%', '1.1%'],
                    ['Deflated Sharpe ratio above 0.95, implied trials (about 4)', '7.1%', '2.6%'],
                    ['Timing test p below 0.05', '1 coin', ''],
                  ].map(([test, coins, shuffled]) => (
                    <tr key={test} className="border-t border-gray-100">
                      <td className="pr-4 py-1">{test}</td>
                      <td className="pr-4 py-1">{coins}</td>
                      <td className="py-1">{shuffled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Without deflating, the best crossover passed on pure noise more than twice as often as a 5% test should, and
              counting all 15 as independent overcorrected. The coins that passed the deflated test had mostly risen anyway.
              The timing test found one coin below 0.05 where chance alone would give three or four, and walk-forward
              crossovers had a median Sharpe ratio of 0.32 against 0.35 for holding over the same days. On this evidence
              the crossovers describe the trend rather than predict it.
            </p>
            <p className="text-sm text-gray-600">
              Limits: one year, so 145 days or so out of sample per coin and no 200-day crossover; costs are a flat rate at
              the close, while spreads widen when crossovers fire; shuffling also removes volatility clustering; and the
              coins move together, so 70 coins are far fewer than 70 independent tests.
            </p>
            {btcSignals && (
              <div className="rounded-lg bg-gray-50 p-3 text-sm">
                <p className="text-xs font-medium text-gray-500 mb-2">Live on Bitcoin, daily closes up to {btcSignals.asOf}</p>
                <p>
                  Best crossover {btcSignals.best.short === 1 ? 'price' : `${btcSignals.best.short}d`} / {btcSignals.best.long}d,
                  Sharpe {btcSignals.best.sharpe.toFixed(2)} · deflated Sharpe ratio {pct(btcSignals.best.deflatedSharpe, 0)} with
                  about {btcSignals.impliedTrials.toFixed(1)} independent trials · timing p = {btcSignals.timingPValue.toFixed(2)} ·
                  walk-forward Sharpe {btcSignals.walkForward.strategy.sharpe.toFixed(2)} against{' '}
                  {btcSignals.walkForward.holding.sharpe.toFixed(2)} holding over {btcSignals.walkForward.days} days
                </p>
              </div>
            )}
          </Section>

          <Section id="performance" title="Return, drawdown and beta" code={['backend/src/models/performance.ts']}>
            <p>On daily simple returns, with the risk-free rate taken as 0, the usual convention for crypto:</p>
            <Formula tex="\text{Sharpe} = \frac{\bar R}{s_R}\sqrt{N}, \qquad \text{Sortino} = \frac{\bar R}{\sqrt{\frac{1}{n}\sum_t \min(R_t, 0)^2}}\sqrt{N}, \qquad \text{Calmar} = \frac{\left(P_n / P_1\right)^{N/(n-1)} - 1}{\left|\text{MDD}\right|}" />
            <Formula tex="DD_t = \frac{P_t}{\max_{s \le t} P_s} - 1, \qquad \text{MDD} = \min_t DD_t, \qquad \beta = \frac{\operatorname{Cov}(R, R_{\text{BTC}})}{\operatorname{Var}(R_{\text{BTC}})}" />
            <p>
              The longest drawdown is the most consecutive days spent below a previous high. Beta and correlation use only
              the dates both coins have, over the year and the last 90 days.
            </p>
            <Live summary={btc}>
              {s =>
                s.performance && (
                  <p>
                    annualized return {pct(s.performance.annualizedReturn, 1)} · Sharpe {s.performance.sharpeRatio?.toFixed(2)} ·
                    Sortino {s.performance.sortinoRatio?.toFixed(2)} · maximum drawdown{' '}
                    {pct(s.performance.drawdown.maxDrawdown, 1)} ({s.performance.drawdown.peakDate} to{' '}
                    {s.performance.drawdown.troughDate})
                  </p>
                )
              }
            </Live>
          </Section>

          <Section id="regime" title="Regime" code={['backend/src/models/regime.ts']}>
            <p>
              A simple threshold regime, shown as a badge on each coin and on the Markets page. It describes the recent
              state of the market for a coin; it is not a signal to buy or sell.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Trend</strong> compares the latest close with its 200-day simple moving average:
                <Formula tex="\text{trend} = \begin{cases} \text{up} & P_n > \frac{1}{200}\sum_{i=n-199}^{n} P_i \\ \text{down} & \text{otherwise} \end{cases}" />
              </li>
              <li>
                <strong>Volatility level</strong> ranks the latest 30-day realized volatility among every 30-day window
                in the past year: below the 33rd percentile is low, above the 67th is high.
                <Formula tex="p = \frac{1}{m}\sum_{j=1}^{m} \mathbf{1}\left[\hat\sigma_{30,j} \le \hat\sigma_{30,m}\right]" />
              </li>
            </ul>
            <p className="text-sm text-gray-600">
              Both are relative to the coin itself, so a stablecoin can be in high volatility for a stablecoin. Coins
              with fewer than 200 closes, or a price that never moved, get no regime.
            </p>
            <Live summary={btc}>
              {s =>
                s.regime && (
                  <p>
                    {s.regime.trend === 'up' ? 'uptrend' : 'downtrend'}: price {s.regime.priceToMovingAverage.toFixed(3)}× its
                    200-day average · 30-day volatility at the {Math.round(s.regime.volatilityPercentile * 100)}th percentile,{' '}
                    {s.regime.volatilityLevel}
                  </p>
                )
              }
            </Live>
          </Section>

          <Section
            id="hidden-markov"
            title="Hidden Markov model"
            code={['batch/cql_batch/hmm.py', 'batch/cql_batch/fit_regimes.py']}
          >
            <p>
              A two-state model of daily log returns, shown in its own panel on the Risk tab. Each day is in a calm or a
              turbulent state with its own normal distribution, and the state follows a Markov chain. It is the one model
              fitted in Python, by a nightly job with its own container.
            </p>
            <Formula tex="r_t \mid S_t = j \sim N(\mu_j, \sigma_j^2)" />
            <Formula tex="P(S_{t+1} = j \mid S_t = i) = a_{ij}" />
            <p>
              The forward recursion gives the likelihood, summing over every path of states, and its output is the{' '}
              <strong>filtered</strong> probability, which uses only returns up to that day:
            </p>
            <Formula tex="\alpha_t(j) = \frac{b_j(r_t) \sum_i \alpha_{t-1}(i)\, a_{ij}}{c_t}" />
            <Formula tex="\log L = \sum_{t=1}^{n} \log c_t" />
            <p>
              Parameters are fitted by expectation-maximization from ten starts, keeping the highest likelihood. Each
              state's variance is floored at 0.1% of the sample variance, because the likelihood is otherwise unbounded as
              a state collapses onto a few similar returns. The backward recursion adds later data to give the{' '}
              <strong>smoothed</strong> probability, the thin line on the chart.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Two states</strong> are fixed because BIC prefers two for 79 of 102 coins, three for 18 and one for
                5. Where two states don't beat one normal by BIC, the panel says so and shows no state.
              </li>
              <li>
                <strong>The states describe volatility, not direction.</strong> Simulating a year from the fitted Bitcoin
                model, the turbulent state's mean has a standard error about five times the estimate. Volatilities are
                identified to within 6–14%, while the turbulent state's stay probability has a 90% range of about 0.4 to
                0.85.
              </li>
            </ul>
            <p>
              <strong>Why it doesn't replace the badge.</strong> Each coin's model was refitted weekly on the previous 180
              returns and scored on the following days, using only data available at the time. Among the 82 coins with
              daily volatility of at least 0.5%:
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="pr-4 py-1 font-medium">Next day</th>
                    <th className="pr-4 py-1 font-medium">Hidden Markov</th>
                    <th className="py-1 font-medium">Threshold percentile</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Move after high vs low state (median ratio)', '1.47×', '1.43×'],
                    ['Correlation with the size of the move (median)', '0.11', '0.16'],
                  ].map(([measure, model, threshold]) => (
                    <tr key={measure} className="border-t border-gray-100">
                      <td className="pr-4 py-1">{measure}</td>
                      <td className="pr-4 py-1">{model}</td>
                      <td className="py-1">{threshold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Its one-day distribution is better: it beats a normal with constant variance for 77 of those coins and with
              EWMA variance for 69, though a mixture's fatter tails explain at least part of that. It does not predict the
              size of the next move better than the simpler percentile, so the badge stays.
            </p>
            <p className="text-sm text-gray-600">
              Limits: normal within each state, so a one-off large move reads as a switch; time in a state is geometric;
              and the chart's history uses this year's parameters, so it is not a true out-of-sample record.
            </p>
            {btcRegime?.supported && (
              <div className="rounded-lg bg-gray-50 p-3 text-sm">
                <p className="text-xs font-medium text-gray-500 mb-2">Live on Bitcoin, daily closes up to {btcRegime.asOf}</p>
                <p>
                  {pct(btcRegime.turbulentProbability, 0)} chance of the turbulent state · calm{' '}
                  {pct(btcRegime.states[0].annualizedVolatility, 0)} volatility, about{' '}
                  {btcRegime.states[0].expectedDays.toFixed(0)} days · turbulent{' '}
                  {pct(btcRegime.states[1].annualizedVolatility, 0)} volatility, about{' '}
                  {btcRegime.states[1].expectedDays.toFixed(1)} days
                </p>
              </div>
            )}
          </Section>

          <Section
            id="portfolios"
            title="Portfolio construction"
            code={['backend/src/models/covariance.ts', 'backend/src/models/portfolio.ts']}
          >
            <p>
              These models drive the{' '}
              <Link to="/portfolios" className="text-primary-600 hover:text-primary-700">
                Portfolios
              </Link>{' '}
              page, rebuilt every night from the last 90 days of the 20 largest coins. Its defaults come from a simulation
              and an out-of-sample backtest on those coins. Besides stablecoins, which the volatility screen removes, it
              leaves out tokenized gold and loans by name: they move enough to pass the screen, and minimum variance would
              hold them as its least volatile assets.
            </p>
            <p>
              <strong>Covariance shrinkage.</strong> With <Formula inline tex="p" /> coins and <Formula inline tex="n" /> days,
              the sample covariance estimates <Formula inline tex="p(p+1)/2" /> numbers. An optimizer leans hardest on the
              directions that look safest by chance, and with <Formula inline tex="n \le p" /> the matrix is singular. Ledoit
              and Wolf shrink the maximum-likelihood estimate <Formula inline tex="S" /> towards a structured target{' '}
              <Formula inline tex="F" />, with the intensity <Formula inline tex="\delta" /> estimated to minimize expected
              squared error:
            </p>
            <Formula tex="\hat\Sigma = \delta F + (1 - \delta) S" />
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Identity target</strong>, scikit-learn's default: <Formula inline tex="F = \bar s I" />, with{' '}
                <Formula inline tex="\bar s" /> the average variance. It pulls every correlation towards zero.
              </li>
              <li>
                <strong>Constant-correlation target</strong>: it keeps each variance and sets every correlation to the
                average, <Formula inline tex="\bar r" />.
                <Formula tex="F_{ii} = s_{ii}, \qquad F_{ij} = \bar r \sqrt{s_{ii} s_{jj}}" />
              </li>
            </ul>
            <p>
              In a simulation with two common factors, like crypto's strong common moves, shrinking towards the identity made
              the minimum-variance portfolio worse than no shrinkage at every window length: 13.3% more variance than the best
              possible with 30 days of 20 assets, against 6.8% for the sample covariance. Constant correlation roughly halved
              the sample's excess, to 3.3%, so it is the default.
            </p>
            <p>
              <strong>Long-only portfolios.</strong> Weights are non-negative and sum to 1, and minimum variance and the
              frontier can cap each one at <Formula inline tex="u" />:
            </p>
            <Formula tex="\begin{gathered} \min_w\; w'\hat\Sigma w \\ \text{subject to} \;\; \textstyle\sum_i w_i = 1, \;\; 0 \le w_i \le u \end{gathered}" />
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Minimum variance</strong> is solved by the primal active-set method (Nocedal and Wright, Algorithm
                16.3). At the optimum, every coin strictly between the bounds has the same marginal variance{' '}
                <Formula inline tex="(\hat\Sigma w)_i" />, every coin at zero has at least that much, and every coin at the
                cap at most.
              </li>
              <li>
                <strong>Risk parity</strong> gives each coin an equal share of variance. Following Spinu (2013), it is found by
                Newton's method on a strictly convex problem, then scaled to sum to 1:
                <Formula tex="\begin{gathered} w_i (\hat\Sigma w)_i = \frac{w'\hat\Sigma w}{p} \\ w = \frac{y}{\sum_i y_i} \\ y = \arg\min_{y > 0}\; \tfrac12 y'\hat\Sigma y - \tfrac1p \textstyle\sum_i \log y_i \end{gathered}" />
              </li>
              <li>
                <strong>The efficient frontier</strong> is the minimum variance at evenly spaced target returns. Each point
                minimizes <Formula inline tex="\tfrac12 w'\hat\Sigma w - t\, \mu' w" />, with <Formula inline tex="t" />{' '}
                found by bisection, since the portfolio's return rises continuously with it.
              </li>
            </ul>
            <p>
              <strong>Out of sample.</strong> Every 30 days, the 20 largest coins by market cap with daily volatility of at
              least 0.5% were chosen, each portfolio was set from the previous 90 or 180 days, and it was held without trading
              until the next rebalance. Averages over six schedules, from late April to November 20, 2026:
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="pr-4 py-1 font-medium">Portfolio</th>
                    <th className="pr-4 py-1 font-medium">Annualized volatility</th>
                    <th className="pr-4 py-1 font-medium">Effective holdings</th>
                    <th className="py-1 font-medium">Realized ÷ forecast volatility, worst period</th>
                  </tr>
                </thead>
                <tbody>
                  {PORTFOLIO_BACKTEST.map(([name, volatility, holdings, worst]) => (
                    <tr key={name} className="border-t border-gray-100">
                      <td className="pr-4 py-1">{name}</td>
                      <td className="pr-4 py-1">{volatility}</td>
                      <td className="pr-4 py-1">{holdings}</td>
                      <td className="py-1">{worst}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-500">
              Effective holdings are <Formula inline tex="1 / \sum_i w_i^2" />: 20 for equal weights, 1 for a single coin.
            </p>
            <p>
              Uncapped minimum variance cut volatility almost in half, but by holding two to four coins' worth, mostly TRON.
              The October rebalances held 59–80% TRON, which fell 6.7% on October 31 and 7.8% on November 1, and their realized
              volatility was two to three times the forecast. Outside October they overstated their risk. A 20% cap kept about
              two-thirds of the reduction, and its worst period was close to cap-weighted's, so the portfolio page uses it. The
              highest-Sharpe portfolio, which leans on the window's average returns, was the riskiest and traded about half its
              weight each month. The page shows it as hindsight, not as advice.
            </p>
            <p className="text-sm text-gray-600">
              Limits: the coins come from today's top 100, so coins that have since fallen out are missing from earlier
              rebalances; seven months and one episode decide the forecast results; there are no transaction costs; and
              daily closes understate how coins that trade around the clock move together within a day.
            </p>
          </Section>

          <Section id="validation" title="How the models are validated">
            <p>
              Each model has a reference implementation in Python, written from the formulas above. A script runs it on a
              fixed year of Bitcoin closes, compares it with a standard library and refuses to write a fixture if they
              disagree. The TypeScript tests then compare against the fixture. Each model was also run over every stored
              coin to catch cases the Bitcoin sample never reaches, such as stablecoins whose price barely moves. The
              hidden Markov model runs in Python, so it is compared directly with independent libraries.
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="pr-4 py-1 font-medium">Model</th>
                    <th className="pr-4 py-1 font-medium">Reference checked against</th>
                    <th className="py-1 font-medium">Matches to</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Returns, moments', 'scipy, pandas', '1e-14 (returns), 1e-10 (moments)'],
                    ['Rolling and EWMA volatility', 'pandas rolling and ewm', '1e-12'],
                    ['HAR-RV', 'statsmodels OLS', '1e-9'],
                    ['GARCH(1,1)', 'multi-start maximum likelihood; arch as a cross-check', 'log-likelihood 1e-4, parameters 1e-3'],
                    ['Ljung-Box, AIC, BIC', 'statsmodels acorr_ljungbox', '1e-12'],
                    ['Probability functions', 'scipy, 353 values into the tails', '1.3e-13'],
                    ['Historical and normal VaR/ES', 'numpy, scipy', '1e-12'],
                    ['Student-t VaR/ES', 'scipy t.fit, polished to the maximum', 'likelihood 1e-8, VaR 1e-6'],
                    ['GARCH-filtered VaR/ES', 'the GARCH reference', 'about 1e-6; identical exception days'],
                    ['Kupiec, Christoffersen', 'scipy chi-square', '1e-10'],
                    ['Return, drawdown, beta', 'pandas, numpy, scipy linregress', '1e-12'],
                    ['Regime', 'pandas rolling mean, rolling std and rank', '1e-12'],
                    ['Hidden Markov', 'enumerating every state path; hmmlearn; statsmodels', 'recursions 1e-12, EM steps 1e-9, likelihood 1e-9'],
                    ['Monte Carlo', "numpy's SFC64; scipy Kolmogorov-Smirnov tests; closed forms", 'generator bit for bit; paths 1e-12'],
                    ['Signal backtests', 'pandas rolling mean; the deflated Sharpe ratio paper\'s worked example', 'positions and walk-forward choices identical; returns 1e-15; Sharpe tests 1e-12'],
                    ['Covariance shrinkage', 'scikit-learn LedoitWolf, PyPortfolioOpt', '1e-12'],
                    ['Portfolios', 'scipy SLSQP, with the optimality conditions then solved exactly; closed forms', 'weights 1e-10 (minimum variance), 1e-8 (risk parity)'],
                  ].map(([model, against, tolerance]) => (
                    <tr key={model} className="border-t border-gray-100">
                      <td className="pr-4 py-1">{model}</td>
                      <td className="pr-4 py-1">{against}</td>
                      <td className="py-1">{tolerance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-500">
              Reference code:{' '}
              <a href={`${SOURCE}/validation`} className="text-primary-600 hover:text-primary-700 font-mono">
                validation/
              </a>
              . Full write-ups with outputs:{' '}
              <a href={`${SOURCE}/validation/notebooks/garch.ipynb`} className="text-primary-600 hover:text-primary-700 font-mono">
                garch.ipynb
              </a>
              ,{' '}
              <a href={`${SOURCE}/validation/notebooks/value_at_risk.ipynb`} className="text-primary-600 hover:text-primary-700 font-mono">
                value_at_risk.ipynb
              </a>
              ,{' '}
              <a href={`${SOURCE}/validation/notebooks/hmm.ipynb`} className="text-primary-600 hover:text-primary-700 font-mono">
                hmm.ipynb
              </a>
              ,{' '}
              <a href={`${SOURCE}/validation/notebooks/monte_carlo.ipynb`} className="text-primary-600 hover:text-primary-700 font-mono">
                monte_carlo.ipynb
              </a>
              ,{' '}
              <a href={`${SOURCE}/validation/notebooks/backtest.ipynb`} className="text-primary-600 hover:text-primary-700 font-mono">
                backtest.ipynb
              </a>
              ,{' '}
              <a href={`${SOURCE}/validation/notebooks/portfolio.ipynb`} className="text-primary-600 hover:text-primary-700 font-mono">
                portfolio.ipynb
              </a>
            </p>
          </Section>

          <Section id="references" title="References">
            <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-700">
              <li>Bailey, D. H. and López de Prado, M. (2012). The Sharpe ratio efficient frontier. <em>Journal of Risk</em>, 15(2), 3–44.</li>
              <li>Bailey, D. H. and López de Prado, M. (2014). The deflated Sharpe ratio: correcting for selection bias, backtest overfitting and non-normality. <em>Journal of Portfolio Management</em>, 40(5), 94–107.</li>
              <li>Barone-Adesi, G., Giannopoulos, K. and Vosper, L. (1999). VaR without correlations for portfolios of derivative securities. <em>Journal of Futures Markets</em>, 19(5), 583–602.</li>
              <li>Baum, L. E., Petrie, T., Soules, G. and Weiss, N. (1970). A maximization technique occurring in the statistical analysis of probabilistic functions of Markov chains. <em>Annals of Mathematical Statistics</em>, 41(1), 164–171.</li>
              <li>Bollerslev, T. (1986). Generalized autoregressive conditional heteroskedasticity. <em>Journal of Econometrics</em>, 31(3), 307–327.</li>
              <li>Box, G. E. P. and Muller, M. E. (1958). A note on the generation of random normal deviates. <em>Annals of Mathematical Statistics</em>, 29(2), 610–611.</li>
              <li>Christoffersen, P. F. (1998). Evaluating interval forecasts. <em>International Economic Review</em>, 39(4), 841–862.</li>
              <li>Corsi, F. (2009). A simple approximate long-memory model of realized volatility. <em>Journal of Financial Econometrics</em>, 7(2), 174–196.</li>
              <li>Dempster, A. P., Laird, N. M. and Rubin, D. B. (1977). Maximum likelihood from incomplete data via the EM algorithm. <em>Journal of the Royal Statistical Society B</em>, 39(1), 1–38.</li>
              <li>Glasserman, P. (2004). <em>Monte Carlo Methods in Financial Engineering</em>. Springer.</li>
              <li>Hamilton, J. D. (1989). A new approach to the economic analysis of nonstationary time series and the business cycle. <em>Econometrica</em>, 57(2), 357–384.</li>
              <li>Jagannathan, R. and Ma, T. (2003). Risk reduction in large portfolios: why imposing the wrong constraints helps. <em>Journal of Finance</em>, 58(4), 1651–1683.</li>
              <li>J.P. Morgan/Reuters (1996). <em>RiskMetrics — Technical Document</em>, 4th edition.</li>
              <li>Kupiec, P. H. (1995). Techniques for verifying the accuracy of risk measurement models. <em>Journal of Derivatives</em>, 3(2), 73–84.</li>
              <li>Lanczos, C. (1964). A precision approximation of the gamma function. <em>SIAM Journal on Numerical Analysis, Series B</em>, 1, 86–96.</li>
              <li>Ledoit, O. and Wolf, M. (2004). A well-conditioned estimator for large-dimensional covariance matrices. <em>Journal of Multivariate Analysis</em>, 88(2), 365–411.</li>
              <li>Ledoit, O. and Wolf, M. (2004). Honey, I shrunk the sample covariance matrix. <em>Journal of Portfolio Management</em>, 30(4), 110–119.</li>
              <li>Ljung, G. M. and Box, G. E. P. (1978). On a measure of lack of fit in time series models. <em>Biometrika</em>, 65(2), 297–303.</li>
              <li>Lo, A. W. (2002). The statistics of Sharpe ratios. <em>Financial Analysts Journal</em>, 58(4), 36–52.</li>
              <li>Markowitz, H. (1952). Portfolio selection. <em>Journal of Finance</em>, 7(1), 77–91.</li>
              <li>Marsaglia, G. and Tsang, W. W. (2000). A simple method for generating gamma variables. <em>ACM Transactions on Mathematical Software</em>, 26(3), 363–372.</li>
              <li>Nocedal, J. and Wright, S. J. (2006). <em>Numerical Optimization</em>, 2nd edition. Springer.</li>
              <li>Press, W. H., Teukolsky, S. A., Vetterling, W. T. and Flannery, B. P. (2007). <em>Numerical Recipes</em>, 3rd edition. Cambridge University Press.</li>
              <li>Rabiner, L. R. (1989). A tutorial on hidden Markov models and selected applications in speech recognition. <em>Proceedings of the IEEE</em>, 77(2), 257–286.</li>
              <li>Schwarz, G. (1978). Estimating the dimension of a model. <em>Annals of Statistics</em>, 6(2), 461–464.</li>
              <li>Sharpe, W. F. (1966). Mutual fund performance. <em>Journal of Business</em>, 39(1), 119–138.</li>
              <li>Sortino, F. A. and van der Meer, R. (1991). Downside risk. <em>Journal of Portfolio Management</em>, 17(4), 27–31.</li>
              <li>Spinu, F. (2013). An algorithm for computing risk parity weights. SSRN 2297383.</li>
              <li>White, H. (2000). A reality check for data snooping. <em>Econometrica</em>, 68(5), 1097–1126.</li>
            </ol>
          </Section>
        </div>
      </div>
    </>
  );
}
