import type { AnnotationKind, AnnotationPayload } from '@/lib/annotations';
import type { HandRecord, HandText, Room, TournamentRecord } from '@/lib/poker/types';

export interface HandFileInfo {
  path: string;
  size: number;
  mtimeMs: number;
}

export interface CloudStatus {
  configured: boolean;
  url: string | null;
}

/** Position in a cloud change feed: rows are ordered by (updated_at, id). */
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

/** API exposed by electron/preload.ts. Undefined when running in a plain browser. */
export interface PokhairApi {
  /** `process.platform` of the desktop app ('darwin' hides the title bar behind the sidebar). */
  platform: string;
  selectFolder(room: Room): Promise<string | null>;
  /** Lists the .txt files of `dir` and watches it as the history folder of `room`. */
  openFolder(dir: string, room: Room): Promise<HandFileInfo[]>;
  readFile(filePath: string): Promise<string>;
  cloudStatus(): Promise<CloudStatus>;
  /** Validates then stores the Turso credentials (token encrypted in the main process, never returned). */
  configureCloud(url: string, token: string): Promise<CloudStatus>;
  disconnectCloud(): Promise<void>;
  /** Upserts records into Turso; resolves with the number of hands sent (0 when not configured). */
  pushToCloud(
    payload: {
      hands: HandRecord[];
      texts: HandText[];
      tournaments: TournamentRecord[];
    } & Partial<AnnotationPayload>,
  ): Promise<number>;
  /** Annotations (notes, tags) changed in Turso after `cursor` (unvalidated records). */
  cloudChanges(kind: AnnotationKind, cursor: CloudCursor): Promise<CloudPage<unknown>>;
  onFolderChanged(callback: () => void): () => void;
}

declare global {
  interface Window {
    pokhair?: PokhairApi;
  }
}
