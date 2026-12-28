import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodb } from '../db/dynamodb';
import type { MarketRiskRow, RegimeModel, RiskSummary } from '../services/riskService';
import type { PortfolioSnapshot } from '../services/portfolioService';
import type { Scenario } from '../services/scenarioService';
import type { SignalSummary } from '../services/signalService';

export interface StoredRiskSummary {
  riskSummary: RiskSummary;
  version: number;
  computedAt: string;
}

// The coin id pattern has no underscores, so this key can never collide with a coin
const MARKET_KEY = '__market__';
// Written by the Python fit-regimes job as a JSON string
const REGIME_MODEL_PREFIX = '__hmm__';
const SCENARIO_PREFIX = '__scenario__';
const SIGNALS_PREFIX = '__signals__';
const PORTFOLIO_KEY = '__portfolio__';

export interface StoredScenario {
  scenario: Scenario;
  version: number;
  computedAt: string;
}

export interface StoredSignals {
  signals: SignalSummary;
  version: number;
  computedAt: string;
}

export interface StoredPortfolios {
  portfolios: PortfolioSnapshot;
  version: number;
  computedAt: string;
}

export interface StoredMarketSnapshot {
  rows: MarketRiskRow[];
  version: number;
  computedAt: string;
}

function tableName(): string {
  return process.env.DYNAMODB_COIN_METRICS_TABLE || 'crypto-analytics-production-coin-metrics';
}

// One row per coin per price date; a rerun on the same day replaces the row
export async function saveRiskSummary(
  date: string,
  riskSummary: RiskSummary,
  version: number,
  computedAt: string
): Promise<void> {
  await dynamodb.send(
    new PutCommand({
      TableName: tableName(),
      Item: { coinId: riskSummary.coinId, date, version, computedAt, riskSummary },
    })
  );
}

export async function getLatestRiskSummary(coinId: string): Promise<StoredRiskSummary | null> {
  const result = await dynamodb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: '#coinId = :coinId',
      ExpressionAttributeNames: { '#coinId': 'coinId' },
      ExpressionAttributeValues: { ':coinId': coinId },
      ScanIndexForward: false,
      Limit: 1,
    })
  );
  return (result.Items?.[0] as StoredRiskSummary | undefined) ?? null;
}

export async function getLatestRegimeModel(coinId: string): Promise<RegimeModel | null> {
  const result = await dynamodb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: '#coinId = :coinId',
      ExpressionAttributeNames: { '#coinId': 'coinId' },
      ExpressionAttributeValues: { ':coinId': REGIME_MODEL_PREFIX + coinId },
      ScanIndexForward: false,
      Limit: 1,
    })
  );
  const row = result.Items?.[0];
  return row ? JSON.parse(row.regimeModel) : null;
}

export async function saveMarketSnapshot(
  date: string,
  rows: MarketRiskRow[],
  version: number,
  computedAt: string
): Promise<void> {
  await dynamodb.send(
    new PutCommand({
      TableName: tableName(),
      Item: { coinId: MARKET_KEY, date, version, computedAt, rows },
    })
  );
}

// Newest first, one per run date
export async function getLatestMarketSnapshots(count: number): Promise<StoredMarketSnapshot[]> {
  const result = await dynamodb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: '#coinId = :coinId',
      ExpressionAttributeNames: { '#coinId': 'coinId' },
      ExpressionAttributeValues: { ':coinId': MARKET_KEY },
      ScanIndexForward: false,
      Limit: count,
    })
  );
  return (result.Items ?? []) as StoredMarketSnapshot[];
}

// Stored as a JSON string: about 40 KB of numbers, which would otherwise be thousands of DynamoDB attributes
export async function saveScenario(scenario: Scenario, version: number, computedAt: string): Promise<void> {
  await dynamodb.send(
    new PutCommand({
      TableName: tableName(),
      Item: { coinId: SCENARIO_PREFIX + scenario.coinId, date: scenario.asOf, version, computedAt, scenario: JSON.stringify(scenario) },
    })
  );
}

export async function getLatestScenario(coinId: string): Promise<StoredScenario | null> {
  const result = await dynamodb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: '#coinId = :coinId',
      ExpressionAttributeNames: { '#coinId': 'coinId' },
      ExpressionAttributeValues: { ':coinId': SCENARIO_PREFIX + coinId },
      ScanIndexForward: false,
      Limit: 1,
    })
  );
  const row = result.Items?.[0];
  return row ? { scenario: JSON.parse(row.scenario), version: row.version, computedAt: row.computedAt } : null;
}

export async function saveSignals(signals: SignalSummary, version: number, computedAt: string): Promise<void> {
  await dynamodb.send(
    new PutCommand({
      TableName: tableName(),
      Item: { coinId: SIGNALS_PREFIX + signals.coinId, date: signals.asOf, version, computedAt, signals: JSON.stringify(signals) },
    })
  );
}

export async function getLatestSignals(coinId: string): Promise<StoredSignals | null> {
  const result = await dynamodb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: '#coinId = :coinId',
      ExpressionAttributeNames: { '#coinId': 'coinId' },
      ExpressionAttributeValues: { ':coinId': SIGNALS_PREFIX + coinId },
      ScanIndexForward: false,
      Limit: 1,
    })
  );
  const row = result.Items?.[0];
  return row ? { signals: JSON.parse(row.signals), version: row.version, computedAt: row.computedAt } : null;
}

// One row per price date, as a JSON string like the scenario
export async function savePortfolios(portfolios: PortfolioSnapshot, version: number, computedAt: string): Promise<void> {
  await dynamodb.send(
    new PutCommand({
      TableName: tableName(),
      Item: { coinId: PORTFOLIO_KEY, date: portfolios.asOf, version, computedAt, portfolios: JSON.stringify(portfolios) },
    })
  );
}

export async function getLatestPortfolios(): Promise<StoredPortfolios | null> {
  const result = await dynamodb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: '#coinId = :coinId',
      ExpressionAttributeNames: { '#coinId': 'coinId' },
      ExpressionAttributeValues: { ':coinId': PORTFOLIO_KEY },
      ScanIndexForward: false,
      Limit: 1,
    })
  );
  const row = result.Items?.[0];
  return row ? { portfolios: JSON.parse(row.portfolios), version: row.version, computedAt: row.computedAt } : null;
}
