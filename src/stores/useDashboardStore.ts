import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { HandFilters } from '@/lib/poker/filters';
import type { Unit } from '@/lib/poker/stats';
import { DEFAULT_SESSION_GAP } from '@/lib/poker/tables';

export type ChartAxis = 'count' | 'date';
export type DashboardTab = 'chart' | 'tables';

interface DashboardState {
  filters: HandFilters;
  unit: Unit;
  axis: ChartAxis;
  tab: DashboardTab;
  /** Minutes without a hand that end a session (tables tab). */
  sessionGap: number;
  setFilters: (filters: HandFilters) => void;
  setUnit: (unit: Unit) => void;
  setAxis: (axis: ChartAxis) => void;
  setTab: (tab: DashboardTab) => void;
  setSessionGap: (minutes: number) => void;
}

export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      filters: { date: 'all', game: 'all', limit: 'all', lastN: 0 },
      unit: 'eur',
      axis: 'count',
      tab: 'chart',
      sessionGap: DEFAULT_SESSION_GAP,
      setFilters: (filters) => set({ filters }),
      setUnit: (unit) => set({ unit }),
      setAxis: (axis) => set({ axis }),
      setTab: (tab) => set({ tab }),
      setSessionGap: (sessionGap) => set({ sessionGap }),
    }),
    // Rehydrated on mount to keep the static pre-render and the first client render identical.
    { name: 'pokhair-dashboard', skipHydration: true },
  ),
);
