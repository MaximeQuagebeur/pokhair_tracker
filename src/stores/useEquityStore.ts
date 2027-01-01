import { create } from 'zustand';
import { emptyBoard, MAX_PLAYERS, MIN_PLAYERS, newPlayer, type CardSlot, type EquityPlayer } from '@/lib/equity/spot';

export type Precision = 'fast' | 'standard' | 'high';

interface EquityState {
  players: EquityPlayer[];
  board: CardSlot[];
  /** Player whose range is displayed. */
  selected: string;
  precision: Precision;
  select: (id: string) => void;
  update: (id: string, patch: Partial<Omit<EquityPlayer, 'id'>>) => void;
  addPlayer: () => void;
  removePlayer: (id: string) => void;
  setBoard: (board: CardSlot[]) => void;
  setPrecision: (precision: Precision) => void;
  reset: () => void;
}

let created = 0;
const makePlayer = (mode: EquityPlayer['mode']) => newPlayer(`p${++created}`, mode);

function freshSpot() {
  const players = [makePlayer('hand'), makePlayer('range')];
  return { players, board: emptyBoard(), selected: players[1].id };
}

/** Spot of the equity calculator, kept while the app is open. */
export const useEquityStore = create<EquityState>()((set) => ({
  ...freshSpot(),
  precision: 'standard',
  select: (selected) => set({ selected }),
  update: (id, patch) => set((s) => ({ players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
  addPlayer: () =>
    set((s) => {
      if (s.players.length >= MAX_PLAYERS) return s;
      const player = makePlayer('range');
      return { players: [...s.players, player], selected: player.id };
    }),
  removePlayer: (id) =>
    set((s) => {
      if (s.players.length <= MIN_PLAYERS) return s;
      const players = s.players.filter((p) => p.id !== id);
      return { players, selected: s.selected === id ? players[1].id : s.selected };
    }),
  setBoard: (board) => set({ board }),
  setPrecision: (precision) => set({ precision }),
  reset: () => set(freshSpot()),
}));
