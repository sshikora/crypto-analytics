// Freezes everything the agent's tools can read into snapshot.json, so every eval run answers from the same data.
// Read-only against production. Prices stay out of the file: the two raw price fields are zeroed, and the daily
// series the tools never return are dropped to keep it small.
//
//   npx tsx eval/agent/freezeSnapshot.ts
import * as dotenv from 'dotenv';
dotenv.config({ quiet: true });

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { liveData } from '../../src/ai/agentData';
import { AgentSnapshot } from '../../src/ai/fixtureData';

async function main() {
  console.log = () => {};
  const coins = await liveData.coins();
  const snapshot: AgentSnapshot = {
    coins,
    riskSummaries: {},
    marketRisk: await liveData.marketRisk(),
    regimeModels: {},
    scenarios: {},
    signals: {},
    portfolios: await liveData.portfolios(),
  };

  for (const row of snapshot.marketRisk?.rows ?? []) {
    if (row.regime) row.regime.movingAverage = 0;
  }

  for (const { coinId } of coins) {
    const [risk, regime, scenario, signals] = await Promise.all([
      liveData.riskSummary(coinId).catch(() => null),
      liveData.regimeModel(coinId),
      liveData.scenario(coinId),
      liveData.signals(coinId),
    ]);
    if (risk && risk.observations > 0) {
      if (risk.garch) {
        risk.garch.conditionalVolatility = [];
        risk.garch.normalQq = [];
      }
      if (risk.regime) risk.regime.movingAverage = 0;
      snapshot.riskSummaries[coinId] = risk;
    }
    if (regime) snapshot.regimeModels[coinId] = { ...regime, history: { dates: [], filtered: [], smoothed: [] } };
    if (scenario) {
      snapshot.scenarios[coinId] = {
        ...scenario,
        startPrice: 0,
        models: scenario.models.map(m => ({ ...m, fan: [], horizons: m.horizons.map(h => ({ ...h, distribution: [] })) })),
      };
    }
    if (signals) {
      snapshot.signals[coinId] = { ...signals, walkForward: { ...signals.walkForward, equity: [], folds: [] } };
    }
  }

  const path = join(__dirname, 'snapshot.json');
  writeFileSync(path, JSON.stringify(snapshot) + '\n');
  process.stderr.write(
    `${coins.length} coins; risk ${Object.keys(snapshot.riskSummaries).length}, regime ` +
      `${Object.keys(snapshot.regimeModels).length}, scenario ${Object.keys(snapshot.scenarios).length}, signals ` +
      `${Object.keys(snapshot.signals).length}; portfolios ${snapshot.portfolios ? 'yes' : 'no'} -> ${path}\n`
  );
}

main().catch(error => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
