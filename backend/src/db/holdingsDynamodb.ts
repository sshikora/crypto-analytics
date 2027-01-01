import { DeleteCommand, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodb } from './dynamodb';

export interface Holding {
  coinId: string;
  quantity: number;
}

export interface StoredHoldings {
  userId: string;
  holdings: Holding[];
  updatedAt: string;
}

function tableName(): string {
  return process.env.DYNAMODB_HOLDINGS_TABLE || 'crypto-analytics-production-portfolio-holdings';
}

export async function getHoldings(userId: string): Promise<StoredHoldings | null> {
  const result = await dynamodb.send(new GetCommand({ TableName: tableName(), Key: { userId } }));
  return (result.Item as StoredHoldings | undefined) ?? null;
}

// The list is replaced as a whole: the page always saves everything the user sees
export async function putHoldings(userId: string, holdings: Holding[], updatedAt: string): Promise<void> {
  await dynamodb.send(new PutCommand({ TableName: tableName(), Item: { userId, holdings, updatedAt } }));
}

export async function deleteHoldings(userId: string): Promise<void> {
  await dynamodb.send(new DeleteCommand({ TableName: tableName(), Key: { userId } }));
}
