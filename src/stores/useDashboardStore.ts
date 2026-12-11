import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Unit } from '@/lib/poker/stats';
import { DEFAULT_SESSION_GAP } from '@/lib/poker/tables';

export type ChartAxis = 'count' | 'date';
export type DashboardTab = 'chart' | 'tables';

interface DashboardState {
  unit: Unit;
  axis: ChartAxis;
  tab: DashboardTab;
  /** Minutes without a hand that end a session (tables tab). */
  sessionGap: number;
  setUnit: (unit: Unit) => void;
  setAxis: (axis: ChartAxis) => void;
  setTab: (tab: DashboardTab) => void;
  setSessionGap: (minutes: number) => void;
}

/** View options of the dashboard; its filters live in useScopeStore. */
export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      unit: 'eur',
      axis: 'count',
      tab: 'chart',
      sessionGap: DEFAULT_SESSION_GAP,
      setUnit: (unit) => set({ unit }),
      setAxis: (axis) => set({ axis }),
      setTab: (tab) => set({ tab }),
      setSessionGap: (sessionGap) => set({ sessionGap }),
    }),
    {
      name: 'pokhair-dashboard',
      skipHydration: true,
      // v1 moved the filters to useScopeStore.
      version: 1,
      migrate: (saved) => {
        const { filters: _filters, ...rest } = (saved ?? {}) as Partial<DashboardState> & { filters?: unknown };
        return rest as DashboardState;
      },
    },
  ),
);
