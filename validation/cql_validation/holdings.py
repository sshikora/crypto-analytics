"""Reference risk figures for a user's holdings matching backend/src/services/holdingsRiskService.ts.

Conventions:
- Holdings are valued at the last common close; weights are value shares. The backend carries a coin's last close
  over days CoinGecko has no price for; the fixture's coins have a close every day, so nothing is filled here.
- Today's weights are applied to each past day's simple returns, so the portfolio's history is that of the
  position held now.
- Volatility uses the last 90 returns: constant-correlation shrinkage (maximum-likelihood divisor) over the coins
  whose daily standard deviation is at least 1e-8, with flat coins' rows and columns left at zero. Volatilities are
  annualized with 365.25 days.
- Risk shares are each coin's share of portfolio variance. The diversification ratio is the weighted average
  volatility over the portfolio's. Correlations are sample correlations, null for flat coins.
- Beta and correlation to Bitcoin compare the portfolio's 90 returns with Bitcoin's.
- One-day 95% VaR and expected shortfall by filtered historical simulation on the last 180 portfolio returns,
  backtested out of sample on every earlier-fitted day; Bitcoin's VaR on the same amount uses the same method.
"""

import numpy as np

from . import portfolio, var

VOLATILITY_WINDOW = 90
VAR_WINDOW = 180
ALPHA = 0.05
FLAT_DAILY_VOLATILITY = 1e-8
DAYS_PER_YEAR = 365.25


def mle_covariance(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.mean((a - a.mean()) * (b - b.mean())))


def measure(closes: np.ndarray, quantities: np.ndarray, bitcoin: np.ndarray) -> dict:
    """`closes` has one column per holding and one row per day, oldest first, on the same days as `bitcoin`."""
    prices = closes[-1]
    values = quantities * prices
    value = float(values.sum())
    w = values / value

    returns = closes[1:] / closes[:-1] - 1
    btc_returns = bitcoin[1:] / bitcoin[:-1] - 1

    window = returns[-VOLATILITY_WINDOW:]
    btc_window = btc_returns[-VOLATILITY_WINDOW:]
    sample = np.cov(window, rowvar=False)
    moving = [i for i in range(len(w)) if np.sqrt(sample[i, i]) >= FLAT_DAILY_VOLATILITY]
    cov = np.zeros((len(w), len(w)))
    shrunk, shrinkage = portfolio.constant_correlation(window[:, moving])
    cov[np.ix_(moving, moving)] = shrunk

    variance = portfolio.portfolio_variance(w, cov)
    sd = np.sqrt(np.diag(cov))
    corr = np.full((len(w), len(w)), np.nan)
    sub = np.corrcoef(window[:, moving], rowvar=False)
    corr[np.ix_(moving, moving)] = sub
    off_diagonal = sub[~np.eye(len(moving), dtype=bool)]

    p_window = window @ w
    btc_variance = mle_covariance(btc_window, btc_window)
    with_btc = mle_covariance(p_window, btc_window)

    p = returns @ w
    model = var.fit_filtered(p[-VAR_WINDOW:])
    var95, es95 = var.filtered_historical(p[-VAR_WINDOW:], ALPHA, model)
    btc_var, _ = var.filtered_historical(btc_returns[-VAR_WINDOW:], ALPHA)
    hits = var.exceptions(p, "filteredHistorical", ALPHA, VAR_WINDOW, {})
    _, p_uc = var.kupiec(hits, ALPHA)
    _, p_ind = var.christoffersen(hits)

    return {
        "value": value,
        "weights": w.tolist(),
        "prices": prices.tolist(),
        "annualizedVolatility": float(np.sqrt(variance * DAYS_PER_YEAR)),
        "coinVolatility": (sd * np.sqrt(DAYS_PER_YEAR)).tolist(),
        "riskShares": portfolio.risk_contributions(w, cov).tolist(),
        "diversificationRatio": float(w @ sd / np.sqrt(variance)),
        "averageCorrelation": float(off_diagonal.mean()),
        "shrinkage": shrinkage,
        "correlations": [[None if np.isnan(v) else float(v) for v in row] for row in corr],
        "effectiveHoldings": float(1 / np.sum(w**2)),
        "betaToBitcoin": with_btc / btc_variance,
        "correlationToBitcoin": with_btc / np.sqrt(mle_covariance(p_window, p_window) * btc_variance),
        "bitcoinAnnualizedVolatility": float(np.sqrt(btc_variance * DAYS_PER_YEAR)),
        "valueAtRisk": var95,
        "expectedShortfall": es95,
        "bitcoinValueAtRisk": btc_var,
        "exceptions": [i for i, h in enumerate(hits) if h],
        "backtestDays": len(hits),
        "kupiecPValue": p_uc,
        "christoffersenPValue": p_ind,
    }
