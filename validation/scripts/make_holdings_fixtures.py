"""Write the holdings risk fixture consumed by backend/src/services/holdingsRiskService.test.ts.

data/holdings_usd_daily.csv holds daily closes for six coins on the dates of the Bitcoin sample, exported from the
stored CoinGecko price history. The portfolio mixes large coins, a stablecoin and a tokenized fund whose price is
flat at 1, which has no volatility and no correlation.

    uv run scripts/make_holdings_fixtures.py
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from cql_validation import holdings  # noqa: E402

FIXTURE_DIR = ROOT.parent / "backend" / "src" / "test" / "fixtures" / "holdings"
QUANTITIES = {
    "bitcoin": 0.5,
    "ethereum": 8,
    "solana": 120,
    "dogecoin": 50000,
    "tether": 5000,
    "blackrock-usd-institutional-digital-liquidity-fund": 2000,
}


def main() -> None:
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    data = pd.read_csv(ROOT / "data" / "holdings_usd_daily.csv")
    coins = list(QUANTITIES)
    closes = data[coins].to_numpy(dtype=float)
    quantities = np.array([QUANTITIES[c] for c in coins], dtype=float)
    reference = holdings.measure(closes, quantities, data["bitcoin"].to_numpy(dtype=float))

    # Risk shares must add to one and the flat fund must carry none of the risk
    if not np.isclose(sum(reference["riskShares"]), 1, rtol=0, atol=1e-12):
        raise SystemExit(f"risk shares sum to {sum(reference['riskShares'])}")
    if reference["riskShares"][-1] != 0 or reference["coinVolatility"][-1] != 0:
        raise SystemExit("the flat fund should have no volatility or risk share")

    fixture = {
        "name": "holdings_daily",
        "description": f"Six coins' daily USD closes from CoinGecko, {data['date'].iloc[0]} to {data['date'].iloc[-1]}",
        "generatedBy": "validation/scripts/make_holdings_fixtures.py",
        "dates": data["date"].tolist(),
        "timestamps": data["timestamp_ms"].tolist(),
        "holdings": [
            {"coinId": c, "quantity": QUANTITIES[c], "prices": data[c].astype(float).tolist()} for c in coins
        ],
        "reference": reference,
    }
    (FIXTURE_DIR / "holdings_daily.json").write_text(json.dumps(fixture, indent=2) + "\n")
    print(
        f"value={reference['value']:.2f} vol={reference['annualizedVolatility']:.4f} "
        f"DR={reference['diversificationRatio']:.4f} VaR={reference['valueAtRisk']:.4%} ES={reference['expectedShortfall']:.4%} "
        f"exceptions={len(reference['exceptions'])}/{reference['backtestDays']} beta={reference['betaToBitcoin']:.4f}"
    )
    print("risk shares", [round(s, 4) for s in reference["riskShares"]])


if __name__ == "__main__":
    main()
