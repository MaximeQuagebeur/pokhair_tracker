import { createClient, type Client, type InStatement } from '@libsql/client/web';
import type { AnnotationKind, AnnotationRecord, AnnotationRecords } from '@/lib/annotations';
import type { HandRecord, TournamentRecord } from '@/lib/poker/types';

/**
 * Turso (libSQL) access over HTTP: `@libsql/client/web` only relies on `fetch`,
 * so it runs in Node (Electron main, Vercel functions) and on the Edge runtime.
 * Server-only: never import it from a client component (the auth token would be required in the bundle).
 */

/** Keep in sync with electron/cloud.ts (writer side). */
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

let client: Client | null = null;
let schemaReady: Promise<unknown> | null = null;

export function getCloudDb(): Client {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) throw new Error('TURSO_DATABASE_URL manquant');
    client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  return client;
}

async function ready(): Promise<Client> {
  const db = getCloudDb();
  schemaReady ??= db.batch(SCHEMA, 'write').catch((err) => {
    schemaReady = null;
    throw err;
  });
  await schemaReady;
  return db;
}

const TABLES = {
  hands: 'hands',
  tournaments: 'tournaments',
  notes: 'player_notes',
  tags: 'player_tags',
  handTags: 'hand_tags',
  handTagLinks: 'hand_tag_links',
  handNotes: 'hand_notes',
  rangeLibraries: 'range_libraries',
  labs: 'labs',
} as const satisfies Record<'hands' | 'tournaments' | AnnotationKind, string>;
export type CloudKind = keyof typeof TABLES;
type CloudRecords = { hands: HandRecord; tournaments: TournamentRecord } & AnnotationRecords;

/** Position in the change feed: rows are ordered by (updated_at, id). */
export interface CloudCursor {
  stamp: number;
  id: string;
}

export interface CloudPage<T> {
  rows: T[];
  /** Resume point for the next call (unchanged when there were no new rows). */
  cursor: CloudCursor;
  done: boolean;
}

/** Records modified after `cursor`, oldest first. */
export async function readChanges<K extends CloudKind>(
  kind: K,
  cursor: CloudCursor,
  limit: number,
): Promise<CloudPage<CloudRecords[K]>> {
  const db = await ready();
  const table = TABLES[kind];
  const { rows } = await db.execute({
    sql: `SELECT id, updated_at, data FROM ${table}
          WHERE updated_at > ? OR (updated_at = ? AND id > ?)
          ORDER BY updated_at, id LIMIT ?`,
    args: [cursor.stamp, cursor.stamp, cursor.id, limit],
  });
  const last = rows.at(-1);
  return {
    rows: rows.map((r) => JSON.parse(String(r.data))),
    cursor: last ? { stamp: Number(last.updated_at), id: String(last.id) } : cursor,
    done: rows.length < limit,
  };
}

export async function readHandText(id: string): Promise<string | null> {
  const db = await ready();
  const { rows } = await db.execute({ sql: 'SELECT text FROM hand_texts WHERE id = ?', args: [id] });
  return rows[0] ? String(rows[0].text) : null;
}

export async function readHandTexts(ids: string[]): Promise<{ id: string; text: string }[]> {
  if (!ids.length) return [];
  const db = await ready();
  const { rows } = await db.execute({
    sql: `SELECT id, text FROM hand_texts WHERE id IN (${ids.map(() => '?').join(',')})`,
    args: ids,
  });
  return rows.map((r) => ({ id: String(r.id), text: String(r.text) }));
}

/**
 * Annotations (notes, tags) are edited on several devices: the most recent edit (`modified_at`) wins.
 * `updated_at` feeds the change feed: max(previous + 1, write time) keeps it strictly increasing
 * whatever the writers' clocks, and a new or restored database starts above the devices' cursors.
 * Same statement as electron/cloud.ts.
 */
function upsertAnnotation(kind: AnnotationKind, row: AnnotationRecord): InStatement {
  const table = TABLES[kind];
  return {
    sql: `INSERT INTO ${table} (id, updated_at, modified_at, data)
          VALUES (?, (SELECT MAX(COALESCE(MAX(updated_at), 0) + 1, ?) FROM ${table}), ?, ?)
          ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, modified_at = excluded.modified_at, data = excluded.data
          WHERE excluded.modified_at > ${table}.modified_at`,
    args: [row.id, Date.now(), row.updatedAt, JSON.stringify(row)],
  };
}

/** Edits made on the PWA (validated by the caller). */
export async function writeAnnotations(kind: AnnotationKind, rows: AnnotationRecord[]) {
  if (!rows.length) return;
  const db = await ready();
  await db.batch(
    rows.map((row) => upsertAnnotation(kind, row)),
    'write',
  );
}
