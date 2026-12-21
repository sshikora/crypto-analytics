// The eval's frozen data lives in a private S3 bucket, since it holds CoinGecko data that stays out of the public
// repository. snapshot.ref.json names the object and its SHA-256; the first load downloads it with your AWS
// credentials and keeps a verified copy in .snapshot/, so later runs work offline.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AgentSnapshot } from '../../src/ai/fixtureData';

export interface SnapshotRef {
  bucket: string;
  key: string;
  sha256: string;
  frozenAt: string;
}

const REF_PATH = join(__dirname, 'snapshot.ref.json');
const CACHE_DIR = join(__dirname, '.snapshot');

const sha256 = (body: string) => createHash('sha256').update(body).digest('hex');
const cachePath = (ref: SnapshotRef) => join(CACHE_DIR, `${ref.sha256}.json`);
const s3 = () => new S3Client({ region: process.env.AWS_REGION ?? 'us-east-1' });

export function readRef(): SnapshotRef {
  return JSON.parse(readFileSync(REF_PATH, 'utf8'));
}

// The snapshot if it is already on this machine, without touching the network
export function cachedSnapshot(): AgentSnapshot | null {
  const path = cachePath(readRef());
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

export async function loadSnapshot(): Promise<AgentSnapshot> {
  const cached = cachedSnapshot();
  if (cached) return cached;
  const ref = readRef();
  const response = await s3().send(new GetObjectCommand({ Bucket: ref.bucket, Key: ref.key }));
  const body = await response.Body!.transformToString();
  if (sha256(body) !== ref.sha256) throw new Error(`s3://${ref.bucket}/${ref.key} does not match the SHA-256 in snapshot.ref.json`);
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cachePath(ref), body);
  return JSON.parse(body);
}

// Uploads a new snapshot under a key that is never reused, then points snapshot.ref.json at it
export async function storeSnapshot(snapshot: AgentSnapshot, bucket: string): Promise<SnapshotRef> {
  const body = JSON.stringify(snapshot) + '\n';
  const frozenAt = new Date().toISOString();
  const hash = sha256(body);
  const ref: SnapshotRef = { bucket, key: `agent/snapshot-${frozenAt.slice(0, 10)}-${hash.slice(0, 12)}.json`, sha256: hash, frozenAt };
  await s3().send(
    new PutObjectCommand({ Bucket: bucket, Key: ref.key, Body: body, ContentType: 'application/json', IfNoneMatch: '*' })
  );
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cachePath(ref), body);
  writeFileSync(REF_PATH, JSON.stringify(ref, null, 2) + '\n');
  return ref;
}
