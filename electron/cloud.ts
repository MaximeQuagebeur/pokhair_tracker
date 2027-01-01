import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client, type InStatement } from '@libsql/client/web';

/** Same schema as src/lib/cloud/db.ts: records are stored as JSON so parser changes need no migration. */
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS hands (id TEXT PRIMARY KEY, timestamp INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS hands_updated_at ON hands (updated_at)',
  'CREATE TABLE IF NOT EXISTS hand_texts (id TEXT PRIMARY KEY, text TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tournaments (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS tournaments_updated_at ON tournaments (updated_at)',
  'CREATE TABLE IF NOT EXISTS player_notes (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS player_notes_updated_at ON player_notes (updated_at)',
  'CREATE TABLE IF NOT EXISTS player_tags (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS player_tags_updated_at ON player_tags (updated_at)',
  'CREATE TABLE IF NOT EXISTS hand_tags (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS hand_tags_updated_at ON hand_tags (updated_at)',
  'CREATE TABLE IF NOT EXISTS hand_tag_links (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS hand_tag_links_updated_at ON hand_tag_links (updated_at)',
  'CREATE TABLE IF NOT EXISTS hand_notes (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS hand_notes_updated_at ON hand_notes (updated_at)',
  'CREATE TABLE IF NOT EXISTS range_libraries (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS range_libraries_updated_at ON range_libraries (updated_at)',
  'CREATE TABLE IF NOT EXISTS labs (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS labs_updated_at ON labs (updated_at)',
];
const BATCH_SIZE = 200;
/** Same kinds as ANNOTATION_KINDS in src/lib/annotations.ts (this process cannot import from src). */
const ANNOTATION_TABLES = {
  tags: 'player_tags',
  notes: 'player_notes',
  handTags: 'hand_tags',
  handTagLinks: 'hand_tag_links',
  handNotes: 'hand_notes',
  rangeLibraries: 'range_libraries',
  labs: 'labs',
} as const;
export type AnnotationKind = keyof typeof ANNOTATION_TABLES;
const ANNOTATION_KINDS = Object.keys(ANNOTATION_TABLES) as AnnotationKind[];

/**
 * Annotations (notes, tags) are edited on several devices: the most recent edit (`modified_at`) wins.
 * `updated_at` feeds the change feed: max(previous + 1, write time) keeps it strictly increasing
 * whatever the writers' clocks, and a new or restored database starts above the devices' cursors.
 * Same statement as src/lib/cloud/db.ts.
 */
function upsertAnnotation(kind: AnnotationKind, row: { id: string; updatedAt: number }): InStatement {
  const table = ANNOTATION_TABLES[kind];
  return {
    sql: `INSERT INTO ${table} (id, updated_at, modified_at, data)
          VALUES (?, (SELECT MAX(COALESCE(MAX(updated_at), 0) + 1, ?) FROM ${table}), ?, ?)
          ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, modified_at = excluded.modified_at, data = excluded.data
          WHERE excluded.modified_at > ${table}.modified_at`,
    args: [row.id, Date.now(), row.updatedAt, JSON.stringify(row)],
  };
}

export interface CloudPayload {
  hands: { id: string; timestamp: number }[];
  texts: { id: string; text: string }[];
  tournaments: { id: string }[];
  /** Notes, tags, ranges… (see ANNOTATION_TABLES). */
  annotations: Record<AnnotationKind, { id: string; updatedAt: number }[]>;
}

export interface CloudCursor {
  stamp: number;
  id: string;
}

interface StoredConfig {
  url: string;
  /** Base64 of the safeStorage-encrypted token (plain text when encryption is unavailable). */
  token: string;
  encrypted: boolean;
}

const configPath = () => path.join(app.getPath('userData'), 'cloud.json');
let client: Client | null = null;
let schemaReady = false;

function readConfig(): { url: string; authToken: string } | null {
  // Dev override: TURSO_DATABASE_URL / TURSO_AUTH_TOKEN in the environment.
  if (process.env.TURSO_DATABASE_URL) {
    return { url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN ?? '' };
  }
  try {
    const stored = JSON.parse(fs.readFileSync(configPath(), 'utf-8')) as StoredConfig;
    const authToken = stored.encrypted
      ? safeStorage.decryptString(Buffer.from(stored.token, 'base64'))
      : stored.token;
    return { url: stored.url, authToken };
  } catch {
    return null;
  }
}

function getClient(): Client | null {
  if (client) return client;
  const config = readConfig();
  if (!config) return null;
  client = createClient(config);
  return client;
}

async function ensureSchema(db: Client) {
  if (schemaReady) return;
  await db.batch(SCHEMA, 'write');
  schemaReady = true;
}

export function cloudStatus() {
  const config = readConfig();
  return { configured: !!config, url: config?.url ?? null };
}

/** Validates the credentials against Turso before persisting them. */
export async function configureCloud(url: string, authToken: string) {
  if (!/^(libsql|https|wss):\/\//.test(url)) throw new Error('URL invalide : elle doit commencer par libsql://');
  const candidate = createClient({ url, authToken });
  await candidate.execute('SELECT 1');
  const encrypted = safeStorage.isEncryptionAvailable();
  const token = encrypted ? safeStorage.encryptString(authToken).toString('base64') : authToken;
  const stored: StoredConfig = { url, token, encrypted };
  await fs.promises.writeFile(configPath(), JSON.stringify(stored), { mode: 0o600 });
  client?.close();
  client = candidate;
  schemaReady = false;
  return cloudStatus();
}

export async function disconnectCloud() {
  client?.close();
  client = null;
  schemaReady = false;
  await fs.promises.rm(configPath(), { force: true });
}

/** Upserts parsed records into Turso. No-op when the cloud is not configured. */
export async function pushToCloud(payload: CloudPayload): Promise<number> {
  const db = getClient();
  if (!db) return 0;
  await ensureSchema(db);
  const statements: ((stamp: number) => InStatement)[] = [
    ...payload.hands.map((h) => (stamp: number) => ({
      sql: 'INSERT OR REPLACE INTO hands (id, timestamp, updated_at, data) VALUES (?, ?, ?, ?)',
      args: [h.id, h.timestamp, stamp, JSON.stringify(h)],
    })),
    ...payload.texts.map((t) => () => ({
      sql: 'INSERT OR REPLACE INTO hand_texts (id, text) VALUES (?, ?)',
      args: [t.id, t.text],
    })),
    ...payload.tournaments.map((t) => (stamp: number) => ({
      sql: 'INSERT OR REPLACE INTO tournaments (id, updated_at, data) VALUES (?, ?, ?)',
      args: [t.id, stamp, JSON.stringify(t)],
    })),
    ...ANNOTATION_KINDS.flatMap((kind) => payload.annotations[kind].map((row) => () => upsertAnnotation(kind, row))),
  ];
  for (let i = 0; i < statements.length; i += BATCH_SIZE) {
    // Strictly increasing per batch so the mobile pull cursor never skips a transaction committed mid-pull.
    lastStamp = Math.max(Date.now(), lastStamp + 1);
    const stamp = lastStamp;
    await db.batch(statements.slice(i, i + BATCH_SIZE).map((build) => build(stamp)), 'write');
  }
  return payload.hands.length;
}

let lastStamp = 0;

const PULL_LIMIT = 500;

/** Notes, tags… modified after `cursor` (edits from the other devices), oldest first. */
export async function readAnnotationChanges(kind: AnnotationKind, cursor: CloudCursor) {
  const db = getClient();
  if (!db) return { rows: [] as unknown[], cursor, done: true };
  await ensureSchema(db);
  const { rows } = await db.execute({
    sql: `SELECT id, updated_at, data FROM ${ANNOTATION_TABLES[kind]}
          WHERE updated_at > ? OR (updated_at = ? AND id > ?)
          ORDER BY updated_at, id LIMIT ?`,
    args: [cursor.stamp, cursor.stamp, cursor.id, PULL_LIMIT],
  });
  const last = rows.at(-1);
  return {
    rows: rows.map((r) => JSON.parse(String(r.data)) as unknown),
    cursor: last ? { stamp: Number(last.updated_at), id: String(last.id) } : cursor,
    done: rows.length < PULL_LIMIT,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** IPC boundary. */
export function toAnnotationKind(value: unknown): AnnotationKind {
  if (ANNOTATION_KINDS.some((kind) => kind === value)) return value as AnnotationKind;
  throw new Error(`Type inconnu : ${String(value)}`);
}

export function toCursor(value: unknown): CloudCursor {
  const stamp = isRecord(value) ? Number(value.stamp) : 0;
  return { stamp: Number.isFinite(stamp) ? stamp : 0, id: isRecord(value) ? String(value.id ?? '') : '' };
}

const isAnnotation = (v: unknown): v is { id: string; updatedAt: number } =>
  isRecord(v) && typeof v.id === 'string' && typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt);

/** IPC boundary: keeps only well-formed records. */
export function sanitizePayload(input: unknown): CloudPayload {
  const list = (key: string) => (isRecord(input) && Array.isArray(input[key]) ? (input[key] as unknown[]) : []);
  return {
    hands: list('hands').filter(
      (h): h is CloudPayload['hands'][number] => isRecord(h) && typeof h.id === 'string' && typeof h.timestamp === 'number',
    ),
    texts: list('texts').filter(
      (t): t is CloudPayload['texts'][number] => isRecord(t) && typeof t.id === 'string' && typeof t.text === 'string',
    ),
    tournaments: list('tournaments').filter(
      (t): t is CloudPayload['tournaments'][number] => isRecord(t) && typeof t.id === 'string',
    ),
    annotations: Object.fromEntries(ANNOTATION_KINDS.map((kind) => [kind, list(kind).filter(isAnnotation)])) as CloudPayload['annotations'],
  };
}
