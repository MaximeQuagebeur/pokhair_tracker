import { create } from 'zustand';
import type { GameFilter } from '@/lib/poker/filters';
import type { SortDir } from '@/lib/poker/hand-search';
import type { PlayerTag as PlayerProfile } from '@/lib/poker/player-tagging';
import type { PlayerSortKey } from '@/lib/poker/players';

/** `all`, `none` (players without tag) or a tag id. */
export type TagFilter = string;
export type ProfileFilter = 'all' | PlayerProfile;

interface PlayersState {
  search: string;
  game: GameFilter;
  tag: TagFilter;
  /** Automatic profile. */
  profile: ProfileFilter;
  sortKey: PlayerSortKey;
  sortDir: SortDir;
  page: number;
  setSearch: (search: string) => void;
  setGame: (game: GameFilter) => void;
  setTag: (tag: TagFilter) => void;
  setProfile: (profile: ProfileFilter) => void;
  /** Same column again: reverses the order. */
  sortBy: (key: PlayerSortKey) => void;
  setSort: (key: PlayerSortKey, dir: SortDir) => void;
  setPage: (page: number) => void;
}

/** Player directory filters, kept while a player profile is open. */
export const usePlayersStore = create<PlayersState>()((set) => ({
  search: '',
  game: 'all',
  tag: 'all',
  profile: 'all',
  sortKey: 'hands',
  sortDir: 'desc',
  page: 0,
  setSearch: (search) => set({ search, page: 0 }),
  setGame: (game) => set({ game, page: 0 }),
  setTag: (tag) => set({ tag, page: 0 }),
  setProfile: (profile) => set({ profile, page: 0 }),
  sortBy: (key) =>
    set((s) => ({
      sortKey: key,
      sortDir: s.sortKey === key ? (s.sortDir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc',
      page: 0,
    })),
  setSort: (sortKey, sortDir) => set({ sortKey, sortDir, page: 0 }),
  setPage: (page) => set({ page }),
}));
