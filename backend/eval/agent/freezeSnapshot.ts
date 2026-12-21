// Freezes everything the agent's tools can read, so every eval run answers from the same data, and stores it in the
// private eval bucket (see snapshotStore.ts). Read-only against production. The daily series the tools never return
// are dropped to keep it small.
//
//   npx tsx eval/agent/freezeSnapshot.ts
import * as dotenv from 'dotenv';
dotenv.config({ quiet: true });

import { liveData } from '../../src/ai/agentData';
import { AgentSnapshot } from '../../src/ai/fixtureData';
import { storeSnapshot } from './snapshotStore';

const BUCKET = process.env.EVAL_SNAPSHOT_BUCKET ?? 'crypto-analytics-production-eval-snapshots';

async function main() {
  console.log = () => {};
  const coins = await liveData.coins();
  const snapshot: AgentSnapshot = {
    coins,
    prices: {},
    riskSummaries: {},
    marketRisk: await liveData.marketRisk(),
    regimeModels: {},
    scenarios: {},
    signals: {},
    portfolios: await liveData.portfolios(),
  };

  for (const { coinId } of coins) {
    const [price, risk, regime, scenario, signals] = await Promise.all([
      liveData.price(coinId),
      liveData.riskSummary(coinId).catch(() => null),
      liveData.regimeModel(coinId),
      liveData.scenario(coinId),
      liveData.signals(coinId),
    ]);
    if (price) snapshot.prices![coinId] = price;
    if (risk && risk.observations > 0) {
      if (risk.garch) {
        risk.garch.conditionalVolatility = [];
        risk.garch.normalQq = [];
      }
      snapshot.riskSummaries[coinId] = risk;
    }
    if (regime) snapshot.regimeModels[coinId] = { ...regime, history: { dates: [], filtered: [], smoothed: [] } };
    if (scenario) {
      snapshot.scenarios[coinId] = {
        ...scenario,
        models: scenario.models.map(m => ({ ...m, fan: [], horizons: m.horizons.map(h => ({ ...h, distribution: [] })) })),
      };
    }
    if (signals) {
      snapshot.signals[coinId] = { ...signals, walkForward: { ...signals.walkForward, equity: [], folds: [] } };
    }
  }

  const ref = await storeSnapshot(snapshot, BUCKET);
  process.stderr.write(
    `${coins.length} coins; price ${Object.keys(snapshot.prices!).length}, risk ${Object.keys(snapshot.riskSummaries).length}, ` +
      `regime ${Object.keys(snapshot.regimeModels).length}, scenario ${Object.keys(snapshot.scenarios).length}, signals ` +
      `${Object.keys(snapshot.signals).length}; portfolios ${snapshot.portfolios ? 'yes' : 'no'} -> s3://${ref.bucket}/${ref.key}\n`
  );
}

main().catch(error => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
