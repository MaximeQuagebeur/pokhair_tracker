import { packLab, unpackLab } from './lab/state';
import type { LabRecord } from './lab/types';
import { playerKey } from './poker/players';
import type { Room } from './poker/types';
import { sanitizeRangeLibrary } from './ranges/engine';
import type { RangeLibraryRecord } from './ranges/types';

/** User annotations (opponent and hand notes, tags), synced between devices (the most recent edit wins). */

export const NOTE_MAX_LENGTH = 5000;
export const TAG_NAME_MAX_LENGTH = 24;
export const LAB_NAME_MAX_LENGTH = 80;

export const TAG_COLORS = {
  red: { label: 'Rouge', bg: '#dc2626', fg: '#ffffff' },
  orange: { label: 'Orange', bg: '#ea580c', fg: '#ffffff' },
  yellow: { label: 'Jaune', bg: '#facc15', fg: '#422006' },
  green: { label: 'Vert', bg: '#16a34a', fg: '#ffffff' },
  blue: { label: 'Bleu', bg: '#2563eb', fg: '#ffffff' },
  purple: { label: 'Violet', bg: '#7c3aed', fg: '#ffffff' },
  pink: { label: 'Rose', bg: '#db2777', fg: '#ffffff' },
  gray: { label: 'Gris', bg: '#52525b', fg: '#ffffff' },
} as const;
export type TagColor = keyof typeof TAG_COLORS;

export const TAG_ICONS = {
  skull: 'Tête de mort',
  crown: 'Couronne',
  snowflake: 'Flocon',
  target: 'Cible',
  shield: 'Bouclier',
  zap: 'Éclair',
  ghost: 'Fantôme',
  bookmark: 'Marque-page',
  flag: 'Drapeau',
  star: 'Étoile',
  eye: 'Œil',
  help: 'Question',
  lightbulb: 'Idée',
} as const;
export type TagIcon = keyof typeof TAG_ICONS;

/** Icons offered when tagging a player / a hand. */
export const PLAYER_TAG_ICONS: readonly TagIcon[] = ['skull', 'crown', 'snowflake', 'target', 'shield', 'zap', 'ghost'];
export const HAND_TAG_ICONS: readonly TagIcon[] = ['bookmark', 'flag', 'star', 'eye', 'help', 'lightbulb', 'target', 'zap', 'skull'];

interface Synced {
  id: string;
  /** Epoch ms of the last edit, compared across devices. */
  updatedAt: number;
  /** 1 while the edit has not reached the cloud (IndexedDB cannot index booleans). */
  dirty?: 0 | 1;
}

/** Note and tag of an opponent, keyed by `playerKey(room, name)`. */
export interface PlayerNote extends Synced {
  room: Room;
  name: string;
  note: string;
  tagId: string | null;
}

export interface PlayerTag extends Synced {
  name: string;
  color: TagColor;
  icon: TagIcon;
  /** Deleted tags are kept so the deletion reaches the other devices. */
  deleted?: boolean;
}

/** Custom tag a hand can carry ("à analyser", "bad beat"…): same fields as a player tag, in its own list. */
export type HandTag = PlayerTag;

/**
 * A tag put on a hand. One record per (hand, tag) rather than one list per hand, so that tagging the same hand
 * on two devices merges instead of overwriting.
 */
export interface HandTagLink extends Synced {
  handId: string;
  tagId: string;
  /** Set when the tag was taken off the hand (kept so the removal reaches the other devices). */
  deleted?: boolean;
}

/**
 * Reserved tag id: a link to it puts the hand in the "Mains à lab" list. Stored with the tag links, it syncs like
 * them, and is never shown as a tag since no tag has this id.
 */
export const LAB_QUEUE_TAG = 'lab-queue';

export const handTagKey = (handId: string, tagId: string) => `${handId}:${tagId}`;

/** Free-form note attached to one hand. */
export interface HandNote extends Synced {
  note: string;
}

/** A remote record replaces the local one only when it was edited later. */
export const isNewer = (remote: Synced, local: Synced | undefined) => !local || remote.updatedAt > local.updatedAt;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStamp = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Validates a note coming from another device (the cloud API stores them as is). */
export function sanitizeNote(input: unknown): PlayerNote | null {
  if (!isRecord(input)) return null;
  const { id, room, name, note, tagId, updatedAt } = input;
  if (room !== 'winamax' && room !== 'betclic') return null;
  if (typeof name !== 'string' || !name || name.length > 100 || id !== playerKey(room, name) || !isStamp(updatedAt)) return null;
  return {
    id,
    room,
    name,
    note: typeof note === 'string' ? note.slice(0, NOTE_MAX_LENGTH) : '',
    tagId: typeof tagId === 'string' && tagId.length <= 64 ? tagId : null,
    updatedAt,
  };
}

export function sanitizeTag(input: unknown): PlayerTag | null {
  if (!isRecord(input)) return null;
  const { id, name, color, icon, deleted, updatedAt } = input;
  if (typeof id !== 'string' || !id || id.length > 64 || typeof name !== 'string' || !isStamp(updatedAt)) return null;
  return {
    id,
    name: name.slice(0, TAG_NAME_MAX_LENGTH),
    color: typeof color === 'string' && Object.hasOwn(TAG_COLORS, color) ? (color as TagColor) : 'gray',
    icon: typeof icon === 'string' && Object.hasOwn(TAG_ICONS, icon) ? (icon as TagIcon) : 'skull',
    updatedAt,
    ...(deleted === true ? { deleted } : {}),
  };
}

export function sanitizeHandTagLink(input: unknown): HandTagLink | null {
  if (!isRecord(input)) return null;
  const { id, handId, tagId, deleted, updatedAt } = input;
  if (typeof handId !== 'string' || !handId || handId.length > 100) return null;
  if (typeof tagId !== 'string' || !tagId || tagId.length > 64) return null;
  if (id !== handTagKey(handId, tagId) || !isStamp(updatedAt)) return null;
  return { id, handId, tagId, updatedAt, ...(deleted === true ? { deleted } : {}) };
}

export function sanitizeHandNote(input: unknown): HandNote | null {
  if (!isRecord(input)) return null;
  const { id, note, updatedAt } = input;
  if (typeof id !== 'string' || !id || id.length > 100 || !isStamp(updatedAt)) return null;
  return { id, note: typeof note === 'string' ? note.slice(0, NOTE_MAX_LENGTH) : '', updatedAt };
}

export function sanitizeRangeLibraryRecord(input: unknown): RangeLibraryRecord | null {
  if (!isRecord(input)) return null;
  const { id, library, updatedAt } = input;
  if (id !== 'main' || !isStamp(updatedAt)) return null;
  const clean = sanitizeRangeLibrary(library);
  return clean ? { id: 'main', library: clean, updatedAt } : null;
}

export function sanitizeLab(input: unknown): LabRecord | null {
  if (!isRecord(input)) return null;
  const { id, name, handId, createdAt, data, deleted, updatedAt } = input;
  if (typeof id !== 'string' || !id || id.length > 64 || !isStamp(createdAt) || !isStamp(updatedAt)) return null;
  const state = unpackLab(data);
  if (!state) return null;
  return {
    id,
    name: typeof name === 'string' ? name.slice(0, LAB_NAME_MAX_LENGTH) : '',
    handId: typeof handId === 'string' && handId && handId.length <= 100 ? handId : null,
    createdAt,
    data: packLab(state),
    updatedAt,
    ...(deleted === true ? { deleted } : {}),
  };
}

/** Kinds of records exchanged with the cloud. Tags come before what refers to them. */
export const ANNOTATION_KINDS = ['tags', 'notes', 'handTags', 'handTagLinks', 'handNotes', 'rangeLibraries', 'labs'] as const;
export type AnnotationKind = (typeof ANNOTATION_KINDS)[number];

export interface AnnotationRecords {
  tags: PlayerTag;
  notes: PlayerNote;
  handTags: HandTag;
  handTagLinks: HandTagLink;
  handNotes: HandNote;
  rangeLibraries: RangeLibraryRecord;
  labs: LabRecord;
}
export type AnnotationRecord = AnnotationRecords[AnnotationKind];
/** Records of every kind, e.g. the local edits waiting to reach the cloud. */
export type AnnotationPayload = { [K in AnnotationKind]: AnnotationRecords[K][] };

/** Validators for the records coming from another device. */
export const ANNOTATION_SANITIZERS: { [K in AnnotationKind]: (input: unknown) => AnnotationRecords[K] | null } = {
  tags: sanitizeTag,
  notes: sanitizeNote,
  handTags: sanitizeTag,
  handTagLinks: sanitizeHandTagLink,
  handNotes: sanitizeHandNote,
  rangeLibraries: sanitizeRangeLibraryRecord,
  labs: sanitizeLab,
};
