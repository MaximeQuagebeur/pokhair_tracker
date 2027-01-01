import Dexie, { type Table } from 'dexie';
import {
  ANNOTATION_KINDS,
  ANNOTATION_SANITIZERS,
  handTagKey,
  isNewer,
  LAB_NAME_MAX_LENGTH,
  NOTE_MAX_LENGTH,
  TAG_NAME_MAX_LENGTH,
  type AnnotationKind,
  type AnnotationPayload,
  type AnnotationRecord,
  type AnnotationRecords,
  type HandTag,
  type HandTagLink,
  type HandNote,
  type PlayerNote,
  type PlayerTag,
} from './annotations';
import { blankLab, packLab } from './lab/state';
import type { LabRecord } from './lab/types';
import { isBetclicHistory, parseBetclicFile } from './poker/betclic-parser';
import { playerKey } from './poker/players';
import { parseWinamaxFile } from './poker/winamax-parser';
import type { HandRecord, HandText, Room, TournamentRecord } from './poker/types';
import type { PreflopReferenceSpot } from './gto/types';
import type { RangeLibraryRecord, RangeUiRecord } from './ranges/types';

export interface FileRecord {
  path: string;
  size: number;
  mtimeMs: number;
  hands: number;
  tournaments: number;
  parsedAt: number;
}

class PokhairDB extends Dexie {
  hands!: Table<HandRecord, string>;
  handTexts!: Table<HandText, string>;
  tournaments!: Table<TournamentRecord, string>;
  files!: Table<FileRecord, string>;
  playerNotes!: Table<PlayerNote, string>;
  playerTags!: Table<PlayerTag, string>;
  handTags!: Table<HandTag, string>;
  handTagLinks!: Table<HandTagLink, string>;
  handNotes!: Table<HandNote, string>;
  rangeLibraries!: Table<RangeLibraryRecord, string>;
  /** Preflop references imported on this device. */
  gtoReferences!: Table<PreflopReferenceSpot, string>;
  rangeUis!: Table<RangeUiRecord, string>;
  labs!: Table<LabRecord, string>;

  constructor() {
    super('pokhair');
    this.version(1).stores({
      hands: 'id, timestamp, hero, sourceFile',
      files: 'path',
    });
    // v2 parses every game type: force a full re-import.
    this.version(2)
      .stores({ hands: 'id, timestamp, hero, sourceFile, gameType, limit', files: 'path' })
      .upgrade(async (tx) => {
        await tx.table('hands').clear();
        await tx.table('files').clear();
      });
    // v3 reads tournament summary files: re-scan every file.
    this.version(3)
      .stores({
        hands: 'id, timestamp, hero, sourceFile, gameType, limit',
        tournaments: 'id, startTime, gameType, limit',
        files: 'path',
      })
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v4: strict Net Won (collected - invested): recompute every hand.
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v5 stores invested / collected / net explicitly and drops play money: rebuild everything.
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('hands').clear();
        await tx.table('tournaments').clear();
        await tx.table('files').clear();
      });
    // v6 adds positions / replayer fields and stores the raw text of each hand: rebuild everything.
    this.version(6)
      .stores({ handTexts: 'id' })
      .upgrade(async (tx) => {
        await tx.table('hands').clear();
        await tx.table('tournaments').clear();
        await tx.table('files').clear();
      });
    // v7 labels positions from the button backwards (HJ added): re-parse every file.
    this.version(7)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v8 adds `heroAllIn`: re-parse every file.
    this.version(8)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v9 adds board, players in pot, fold to c-bet / 3-bet and hero rake: re-parse every file.
    this.version(9)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v10 tags every record with its room (Winamax / Betclic): re-parse every file.
    this.version(10)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v11 extracts the opponents' stats (player directory) and stores notes / tags: re-parse every file.
    this.version(11)
      .stores({ playerNotes: 'id, dirty', playerTags: 'id, dirty' })
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v12 stores the table size (maxSeats) and adds the hand tags: re-parse every file.
    this.version(12)
      .stores({ handTags: 'id, dirty', handTagLinks: 'id, dirty' })
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v13 adds the Ranges workspace. These are independent user documents: do not re-parse hand histories.
    this.version(13).stores({ rangeLibraries: 'id, updatedAt', rangeUis: 'id, updatedAt' });
    // v14 indexes dirty range libraries for incremental Turso sync.
    this.version(14).stores({ rangeLibraries: 'id, updatedAt, dirty', rangeUis: 'id, updatedAt' });
    // v15 adds notes attached to individual hands; no hand history re-parse is needed.
    this.version(15).stores({ handNotes: 'id, dirty' });
    // v16 adds the labs (user documents): no hand history re-parse is needed.
    this.version(16).stores({ labs: 'id, dirty, handId' });
    // v17 stores every decision of a hand (statistics page): re-parse every file.
    this.version(17)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v18 stores the opponents' stacks, dead blinds and limp opportunities (player profiles): re-parse every file.
    this.version(18)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v19 stores the size of the bets (player panel): re-parse every file.
    this.version(19)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('files').clear();
      });
    // v20 adds the imported GTO references (user documents): no hand history re-parse is needed.
    this.version(20).stores({ gtoReferences: 'id' });
  }
}

export const db = new PokhairDB();

/** Ranges are one local library plus a separately persisted UI cursor, so repainting a grid does not rewrite UI state. */
export async function loadRangeWorkspace() {
  const [library, ui] = await Promise.all([db.rangeLibraries.get('main'), db.rangeUis.get('main')]);
  return { library: library ?? null, ui: ui ?? null };
}

export async function saveRangeLibrary(record: RangeLibraryRecord) {
  await db.transaction('rw', db.rangeLibraries, async () => {
    const current = await db.rangeLibraries.get('main');
    await db.rangeLibraries.put({ ...record, id: 'main', updatedAt: editStamp(current?.updatedAt), dirty: 1 });
  });
  notifyAnnotations();
}

export async function saveRangeUi(record: RangeUiRecord) {
  await db.rangeUis.put(record);
}

const sameRecord = (a: unknown, b: unknown) => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

/**
 * Parses a history file and upserts its hands / tournament results (idempotent by id).
 * Returns only the records that are new or changed, to be pushed to the cloud.
 */
export async function ingestFile(file: { path: string; size: number; mtimeMs: number }, text: string) {
  const parse = isBetclicHistory(text) ? parseBetclicFile : parseWinamaxFile;
  const { hands, texts, tournaments, errors } = parse(text, file.path);
  if (errors.length) console.warn(`[parser] ${file.path}`, errors);
  return db.transaction('rw', [db.hands, db.handTexts, db.tournaments, db.files], async () => {
    const [oldHands, oldTexts, oldTournaments] = await Promise.all([
      db.hands.bulkGet(hands.map((h) => h.id)),
      db.handTexts.bulkGet(texts.map((t) => t.id)),
      db.tournaments.bulkGet(tournaments.map((t) => t.id)),
    ]);
    await db.hands.bulkPut(hands);
    await db.handTexts.bulkPut(texts);
    await db.tournaments.bulkPut(tournaments);
    await db.files.put({ ...file, hands: hands.length, tournaments: tournaments.length, parsedAt: Date.now() });
    return {
      hands: hands.filter((h, i) => !sameRecord(oldHands[i], h)),
      texts: texts.filter((t, i) => oldTexts[i]?.text !== t.text),
      tournaments: tournaments.filter((t, i) => !sameRecord(oldTournaments[i], t)),
    };
  });
}

export async function clearDatabase() {
  await db.transaction('rw', [db.hands, db.handTexts, db.tournaments, db.files], async () => {
    await db.hands.clear();
    await db.handTexts.clear();
    await db.tournaments.clear();
    await db.files.clear();
  });
}

/** Dispatched on `window` after each local note / tag edit (picked up by the cloud sync). */
export const ANNOTATIONS_EVENT = 'pokhair-annotations';

/** Edit time that never goes back, even if the clock does. */
const editStamp = (previous = 0) => Math.max(Date.now(), previous + 1);
const notifyAnnotations = () => window.dispatchEvent(new Event(ANNOTATIONS_EVENT));

export async function savePlayerNote(room: Room, name: string, patch: Partial<Pick<PlayerNote, 'note' | 'tagId'>>) {
  const id = playerKey(room, name);
  await db.transaction('rw', db.playerNotes, async () => {
    const current = await db.playerNotes.get(id);
    await db.playerNotes.put({
      id,
      room,
      name,
      note: '',
      tagId: null,
      ...current,
      ...patch,
      updatedAt: editStamp(current?.updatedAt),
      dirty: 1,
    });
  });
  notifyAnnotations();
}

type TagInput = Pick<PlayerTag, 'name' | 'color' | 'icon'> & { id?: string };

/** Creates (no `id`) or edits a tag of a tag list; returns its id. */
async function saveTag(table: Table<PlayerTag, string>, tag: TagInput): Promise<string> {
  const id = tag.id ?? crypto.randomUUID();
  await db.transaction('rw', table, async () => {
    const current = await table.get(id);
    await table.put({
      id,
      name: tag.name.trim().slice(0, TAG_NAME_MAX_LENGTH),
      color: tag.color,
      icon: tag.icon,
      updatedAt: editStamp(current?.updatedAt),
      dirty: 1,
    });
  });
  notifyAnnotations();
  return id;
}

async function deleteTag(table: Table<PlayerTag, string>, id: string) {
  await db.transaction('rw', table, async () => {
    const current = await table.get(id);
    if (current) await table.put({ ...current, deleted: true, updatedAt: editStamp(current.updatedAt), dirty: 1 });
  });
  notifyAnnotations();
}

export const savePlayerTag = (tag: TagInput) => saveTag(db.playerTags, tag);
/** Players still pointing to a deleted tag are shown without tag. */
export const deletePlayerTag = (id: string) => deleteTag(db.playerTags, id);

export const saveHandTag = (tag: TagInput) => saveTag(db.handTags, tag);
/** Hands still pointing to a deleted tag are shown without it. */
export const deleteHandTag = (id: string) => deleteTag(db.handTags, id);

/** Puts a tag on a hand, or takes it off. */
export async function setHandTag(handId: string, tagId: string, on: boolean) {
  const id = handTagKey(handId, tagId);
  await db.transaction('rw', db.handTagLinks, async () => {
    const current = await db.handTagLinks.get(id);
    const carried = !!current && !current.deleted;
    if (carried === on) return;
    await db.handTagLinks.put({
      id,
      handId,
      tagId,
      ...(on ? {} : { deleted: true }),
      updatedAt: editStamp(current?.updatedAt),
      dirty: 1,
    });
  });
  notifyAnnotations();
}

export async function saveHandNote(handId: string, note: string) {
  await db.transaction('rw', db.handNotes, async () => {
    const current = await db.handNotes.get(handId);
    await db.handNotes.put({
      id: handId,
      note: note.slice(0, NOTE_MAX_LENGTH),
      updatedAt: editStamp(current?.updatedAt),
      dirty: 1,
    });
  });
  notifyAnnotations();
}

/** Creates or edits a lab; returns the stamp of the edit. */
export async function saveLab(id: string, patch: Partial<Pick<LabRecord, 'name' | 'data' | 'handId'>>): Promise<number> {
  const updatedAt = await db.transaction('rw', db.labs, async () => {
    const current = await db.labs.get(id);
    const stamp = editStamp(current?.updatedAt);
    await db.labs.put({
      id,
      handId: null,
      createdAt: stamp,
      ...current,
      ...patch,
      name: (patch.name ?? current?.name ?? '').trim().slice(0, LAB_NAME_MAX_LENGTH),
      data: patch.data ?? current?.data ?? packLab(blankLab()),
      updatedAt: stamp,
      dirty: 1,
    });
    return stamp;
  });
  notifyAnnotations();
  return updatedAt;
}

export async function deleteLab(id: string) {
  await db.transaction('rw', db.labs, async () => {
    const current = await db.labs.get(id);
    if (!current) return;
    await db.labs.put({ ...current, data: packLab(blankLab()), deleted: true, updatedAt: editStamp(current.updatedAt), dirty: 1 });
  });
  notifyAnnotations();
}

const ANNOTATION_TABLES: { [K in AnnotationKind]: Table<AnnotationRecords[K], string> } = {
  tags: db.playerTags,
  notes: db.playerNotes,
  handTags: db.handTags,
  handTagLinks: db.handTagLinks,
  handNotes: db.handNotes,
  rangeLibraries: db.rangeLibraries,
  labs: db.labs,
};
const annotationTable = (kind: AnnotationKind) => ANNOTATION_TABLES[kind] as unknown as Table<AnnotationRecord, string>;

const withoutDirty = <T extends AnnotationRecord>({ dirty: _, ...record }: T) => record as T;

/** Local edits not pushed to the cloud yet (`all`: every record, for a full re-upload). */
export async function localAnnotations(all = false): Promise<AnnotationPayload> {
  const entries = await Promise.all(
    ANNOTATION_KINDS.map(async (kind) => {
      const table = annotationTable(kind);
      const rows = all ? await table.toArray() : await table.where('dirty').equals(1).toArray();
      return [kind, rows.map(withoutDirty)] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as AnnotationPayload;
}

async function clearDirty(table: Table<AnnotationRecord, string>, pushed: AnnotationRecord[]) {
  const stamps = new Map(pushed.map((r) => [r.id, r.updatedAt]));
  // Records edited again while the push was in flight stay dirty.
  await table
    .where(':id')
    .anyOf([...stamps.keys()])
    .modify((record) => {
      if (stamps.get(record.id) === record.updatedAt) record.dirty = 0;
    });
}

export async function markAnnotationsPushed(pushed: AnnotationPayload) {
  await db.transaction('rw', Object.values(ANNOTATION_TABLES), async () => {
    for (const kind of ANNOTATION_KINDS) await clearDirty(annotationTable(kind), pushed[kind]);
  });
}

async function mergeInto(table: Table<AnnotationRecord, string>, rows: (AnnotationRecord | null)[]) {
  const remote = rows.filter((r): r is AnnotationRecord => !!r);
  if (!remote.length) return;
  await db.transaction('rw', table, async () => {
    const local = await table.bulkGet(remote.map((r) => r.id));
    const newer = remote.filter((r, i) => isNewer(r, local[i]));
    if (newer.length) await table.bulkPut(newer.map((r) => ({ ...r, dirty: 0 })));
  });
}

/** Applies the records edited on another device when they are more recent than the local ones. */
export async function mergeAnnotations(kind: AnnotationKind, rows: unknown[]) {
  const sanitize: (input: unknown) => AnnotationRecord | null = ANNOTATION_SANITIZERS[kind];
  await mergeInto(annotationTable(kind), rows.map((row) => sanitize(row)));
}
