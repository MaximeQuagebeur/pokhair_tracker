import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Unit } from '@/lib/poker/stats';
import { DEFAULT_METRICS, type MetricKey } from '@/lib/poker/metrics';
import { DEFAULT_SESSION_GAP, type SessionGrouping } from '@/lib/poker/tables';

export type ChartAxis = 'count' | 'date';

interface DashboardState {
  unit: Unit;
  axis: ChartAxis;
  /** Minutes without a hand that end a session. */
  sessionGap: number;
  /** Rows of the sessions table. */
  sessionGrouping: SessionGrouping;
  /** Figures shown above the results chart. */
  metrics: MetricKey[];
  setUnit: (unit: Unit) => void;
  setAxis: (axis: ChartAxis) => void;
  setSessionGap: (minutes: number) => void;
  setSessionGrouping: (grouping: SessionGrouping) => void;
  setMetrics: (metrics: MetricKey[]) => void;
}

/** View options of the dashboard, results and sessions pages: their filters live in useScopeStore. */
export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      unit: 'eur',
      axis: 'count',
      sessionGap: DEFAULT_SESSION_GAP,
      sessionGrouping: 'session',
      metrics: DEFAULT_METRICS,
      setUnit: (unit) => set({ unit }),
      setAxis: (axis) => set({ axis }),
      setSessionGap: (sessionGap) => set({ sessionGap }),
      setSessionGrouping: (sessionGrouping) => set({ sessionGrouping }),
      setMetrics: (metrics) => set({ metrics }),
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
