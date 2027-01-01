'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp, Table2 } from 'lucide-react';
import { INFO } from '@/components/dashboard/stat-cards';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PopUpButton } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { FloatingTip } from '@/components/ui/tooltip';
import { isCashHand, type DashboardStats } from '@/lib/poker/stats';
import {
  buildSessions,
  positionRows,
  SESSION_GAP_OPTIONS,
  stakeRows,
  totalRow,
  type GroupRow,
  type SessionGrouping,
  type SessionRow,
} from '@/lib/poker/tables';
import type { HandRecord } from '@/lib/poker/types';
import { cn, formatAmount, formatDuration, formatNumber, signed, toneClass } from '@/lib/utils';
import { useDashboardStore } from '@/stores/useDashboardStore';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const startFormat = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

interface Column<R> {
  key: string;
  label: string;
  info: string;
  /** Text columns (dates, labels) are left-aligned, numbers right-aligned. */
  text?: boolean;
  cell: (row: R) => ReactNode;
  /** `null` sorts last, whatever the direction. */
  sortValue: (row: R) => number | null;
}

type SortDir = 'asc' | 'desc';

interface StatsTableProps<R extends { key: string }> {
  columns: Column<R>[];
  rows: R[];
  /** Pinned under the sorted rows. */
  total?: R | null;
  initialSort: { key: string; dir: SortDir };
  /** Makes the rows lead somewhere (the total excepted). */
  onOpen?: (row: R) => void;
  /** What opening a row does, for its tooltip. */
  openTitle?: string;
}

function StatsTable<R extends { key: string }>({ columns, rows, total, initialSort, onOpen, openTitle }: StatsTableProps<R>) {
  const [sort, setSort] = useState(initialSort);
  const sorted = useMemo(() => {
    const column = columns.find((c) => c.key === sort.key);
    if (!column) return rows;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const [x, y] = [column.sortValue(a), column.sortValue(b)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return factor * (x - y);
    });
  }, [columns, rows, sort]);

  const sortBy = (column: Column<R>) =>
    setSort((s) => ({ key: column.key, dir: s.key === column.key ? (s.dir === 'asc' ? 'desc' : 'asc') : column.text ? 'asc' : 'desc' }));
  const cellClass = (column: Column<R>, index: number) =>
    cn(
      'whitespace-nowrap px-3 py-2',
      column.text ? 'text-left' : 'text-right tabular-nums',
      index === 0 && 'sticky left-0 z-10 bg-card pl-5 max-md:pl-4',
    );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-callout">
        <thead>
          <tr className="border-b label-caps [&_th]:font-semibold">
            {columns.map((c, i) => {
              const active = sort.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn(cellClass(c, i), 'font-medium')}
                >
                  <FloatingTip content={c.info}>
                    <button
                      type="button"
                      onClick={() => sortBy(c)}
                      className={cn(
                        'inline-flex items-center gap-0.5 font-semibold hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
                        active && 'text-foreground',
                      )}
                    >
                      {c.label}
                      {active && (sort.dir === 'asc' ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />)}
                    </button>
                  </FloatingTip>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={row.key}
              onClick={onOpen && (() => onOpen(row))}
              title={onOpen && openTitle}
              className={cn('group/row border-b last:border-0 hover:bg-fill-quaternary', onOpen && 'cursor-pointer')}
            >
              {columns.map((c, i) => (
                <td key={c.key} className={cn(cellClass(c, i), i === 0 && 'group-hover/row:shadow-[inset_0_0_0_100vmax_var(--fill-quaternary)]')}>
                  {/* The click bubbles to the row: the button is there for the keyboard. */}
                  {onOpen && i === 0 ? (
                    <button type="button" className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                      {c.cell(row)}
                    </button>
                  ) : (
                    c.cell(row)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr className="border-t font-semibold">
              {columns.map((c, i) => (
                <td key={c.key} className={cellClass(c, i)}>
                  {c.cell(total)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

type WithStats = { key: string; stats: DashboardStats };

const handsColumn = <R extends WithStats>(): Column<R> => ({
  key: 'hands',
  label: 'Mains',
  info: 'Nombre de mains de cash game jouées.',
  cell: (r) => r.stats.hands.toLocaleString('fr-FR'),
  sortValue: (r) => r.stats.hands,
});

const resultColumns = <R extends WithStats>(): Column<R>[] => [
  {
    key: 'net',
    label: 'Gains',
    info: 'Gains nets en € (rake déduit), et en big blinds en dessous.',
    cell: (r) => (
      <div className={toneClass(r.stats.net)}>
        {signed(formatAmount(r.stats.net, 'eur'), r.stats.net)}
        <div className="text-caption font-normal opacity-80">{signed(formatNumber(r.stats.netBB, 1, ' bb'), r.stats.netBB)}</div>
      </div>
    ),
    sortValue: (r) => r.stats.net,
  },
  {
    key: 'winrate',
    label: 'bb/100',
    info: INFO.winrate,
    cell: (r) => <span className={toneClass(r.stats.winrate)}>{formatNumber(r.stats.winrate, 2)}</span>,
    sortValue: (r) => r.stats.winrate,
  },
];

type RatioKey = 'vpip' | 'pfr' | 'threeBet' | 'foldToThreeBet' | 'foldToCbet' | 'wtsd' | 'wsd';

const ratioColumn = <R extends WithStats>(key: RatioKey, label: string): Column<R> => ({
  key,
  label,
  info: INFO[key],
  cell: (r) => formatNumber(r.stats[key], 1),
  sortValue: (r) => r.stats[key],
});

const habitColumns = <R extends WithStats>(): Column<R>[] => [
  ratioColumn('vpip', 'VPIP'),
  ratioColumn('pfr', 'PFR'),
  ratioColumn('threeBet', '3Bet'),
  ratioColumn('foldToThreeBet', 'F3Bet'),
  ratioColumn('foldToCbet', 'FCBet'),
  {
    key: 'af',
    label: 'AF',
    info: INFO.af,
    cell: (r) => formatNumber(r.stats.af, 2),
    sortValue: (r) => r.stats.af,
  },
  ratioColumn('wtsd', 'WTSD'),
  ratioColumn('wsd', 'W$SD'),
];

const dayMonth = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const dayMonthYear = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const monthYear = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const DAY_MS = 86_400_000;
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

function periodLabel(time: number, grouping: Exclude<SessionGrouping, 'session'>) {
  const now = new Date();
  if (grouping === 'year') return String(new Date(time).getFullYear());
  if (grouping === 'month') return capitalize(monthYear.format(time));
  if (sameDay(time, now.getTime())) return 'Aujourd’hui';
  if (sameDay(time, now.getTime() - DAY_MS)) return 'Hier';
  return capitalize((new Date(time).getFullYear() === now.getFullYear() ? dayMonth : dayMonthYear).format(time));
}

const PERIOD_NAMES = { day: 'Jour', month: 'Mois', year: 'Année' };
const GROUPING_OPTIONS: readonly { value: SessionGrouping; label: string }[] = [
  { value: 'session', label: 'Session' },
  { value: 'day', label: 'Jour' },
  { value: 'month', label: 'Mois' },
  { value: 'year', label: 'Année' },
];

const sessionDateColumns: Column<SessionRow>[] = [
  {
    key: 'start',
    label: 'Début',
    info: 'Date de la première main de la session.',
    text: true,
    cell: (r) => (r.key === 'total' ? 'Total' : startFormat.format(r.start)),
    sortValue: (r) => r.start,
  },
  {
    key: 'end',
    label: 'Fin',
    info: 'Date de la dernière main de la session.',
    text: true,
    cell: (r) => (r.key === 'total' ? '' : sameDay(r.start, r.end) ? timeFormat.format(r.end) : startFormat.format(r.end)),
    sortValue: (r) => r.end,
  },
];
const periodColumns = (grouping: Exclude<SessionGrouping, 'session'>): Column<SessionRow>[] => [
  {
    key: 'start',
    label: PERIOD_NAMES[grouping],
    info: 'Une session commencée avant minuit compte en entier pour ce jour-là.',
    text: true,
    cell: (r) => <span className="font-medium">{r.key === 'total' ? 'Total' : periodLabel(r.start, grouping)}</span>,
    sortValue: (r) => r.start,
  },
  {
    key: 'sessions',
    label: 'Sessions',
    info: 'Nombre de sessions commencées sur la période.',
    cell: (r) => r.sessions.toLocaleString('fr-FR'),
    sortValue: (r) => r.sessions,
  },
];
const sessionFigures: Column<SessionRow>[] = [
  {
    key: 'duration',
    label: 'Durée',
    info: 'Temps entre la première et la dernière main de chaque session, pauses entre les sessions exclues.',
    cell: (r) => formatDuration(r.durationMs),
    sortValue: (r) => r.durationMs,
  },
  handsColumn<SessionRow>(),
  ...resultColumns<SessionRow>(),
  {
    key: 'netEv',
    label: 'Net EV',
    info: 'Gains attendus : le résultat des all-in avant la river est remplacé par votre équité dans le pot.',
    cell: (r) => (
      <div className={toneClass(r.stats.ev)}>
        {signed(formatAmount(r.stats.ev, 'eur'), r.stats.ev)}
        <div className="text-caption font-normal opacity-80">{signed(formatNumber(r.stats.evBB, 1, ' bb'), r.stats.evBB)}</div>
      </div>
    ),
    sortValue: (r) => r.stats.ev,
  },
  {
    key: 'netPerHour',
    label: 'Net / h',
    info: 'Gain moyen par heure de jeu, en € et en big blinds en dessous.',
    cell: (r) =>
      r.netPerHour === null ? (
        '—'
      ) : (
        <div className={toneClass(r.netPerHour)}>
          {signed(formatAmount(r.netPerHour, 'eur'), r.netPerHour)}
          <div className="text-caption font-normal opacity-80">{signed(formatNumber(r.bbPerHour, 1, ' bb'), r.bbPerHour ?? 0)}</div>
        </div>
      ),
    sortValue: (r) => r.netPerHour,
  },
  ...habitColumns<SessionRow>(),
];
const SESSION_COLUMNS: Record<SessionGrouping, Column<SessionRow>[]> = {
  session: [...sessionDateColumns, ...sessionFigures],
  day: [...periodColumns('day'), ...sessionFigures],
  month: [...periodColumns('month'), ...sessionFigures],
  year: [...periodColumns('year'), ...sessionFigures],
};

const groupColumns = (label: string, info: string): Column<GroupRow>[] => [
  { key: 'label', label, info, text: true, cell: (r) => r.label, sortValue: (r) => r.order },
  handsColumn<GroupRow>(),
  ...resultColumns<GroupRow>(),
  ...habitColumns<GroupRow>(),
];
const POSITION_COLUMNS = groupColumns('Position', 'Place à la table, dans l’ordre de parole préflop.');
const STAKE_COLUMNS = groupColumns('Stake', 'Limite, blindes et taille de la table, des plus petites limites aux plus grandes.');

export type TableView = 'sessions' | 'positions' | 'stakes';
export const TABLE_VIEWS: readonly { value: TableView; label: string }[] = [
  { value: 'sessions', label: 'Sessions' },
  { value: 'positions', label: 'Positions' },
  { value: 'stakes', label: 'Stakes' },
];

function TableCard({ description, actions, children }: { description: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2.5 max-md:px-4">
        <p className="min-w-0 text-footnote text-muted-foreground">{description}</p>
        {actions}
      </div>
      <div className="border-t pb-1">{children}</div>
    </Card>
  );
}

function SessionsTable({ cash }: { cash: HandRecord[] }) {
  const { sessionGap, setSessionGap, sessionGrouping: grouping, setSessionGrouping } = useDashboardStore();
  const sessions = useMemo(() => buildSessions(cash, sessionGap, grouping), [cash, sessionGap, grouping]);
  const played = sessions.total?.sessions ?? 0;
  const router = useRouter();
  /** The hand history on the hands of a row. The shared filters stay: they already chose the hands of this table. */
  const openHands = ({ start, end }: SessionRow) => {
    const { resetFilters, setFilter, selectHand } = useHandFilterStore.getState();
    resetFilters();
    setFilter('session', {
      start,
      end,
      label: grouping === 'session' ? `${startFormat.format(start)} → ${(sameDay(start, end) ? timeFormat : startFormat).format(end)}` : periodLabel(start, grouping),
    });
    selectHand(null);
    router.push('/hands/');
  };
  return (
    <TableCard
      description={`${played.toLocaleString('fr-FR')} session${played > 1 ? 's' : ''} · une pause de plus de ${sessionGap >= 60 ? `${sessionGap / 60} h` : `${sessionGap} min`} sépare deux sessions`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented aria-label="Regrouper par" size="sm" value={grouping} options={GROUPING_OPTIONS} onChange={setSessionGrouping} />
          <PopUpButton
            label="Pause entre deux sessions"
            prefix="Pause"
            size="sm"
            align="end"
            value={String(sessionGap)}
            options={SESSION_GAP_OPTIONS}
            onChange={(v) => setSessionGap(Number(v))}
          />
        </div>
      }
    >
      <StatsTable key={grouping} columns={SESSION_COLUMNS[grouping]} rows={sessions.rows} total={sessions.total} initialSort={{ key: 'start', dir: 'desc' }} onOpen={openHands} openTitle="Voir les mains" />
    </TableCard>
  );
}

function GroupTable({ cash, view }: { cash: HandRecord[]; view: 'positions' | 'stakes' }) {
  const byPosition = view === 'positions';
  const rows = useMemo(() => (byPosition ? positionRows(cash) : stakeRows(cash)), [cash, byPosition]);
  const total = useMemo(() => totalRow(cash), [cash]);
  return (
    <TableCard description={byPosition ? 'Vos résultats et vos stats selon votre place à la table' : 'Une ligne par limite et par taille de table'}>
      <StatsTable key={view} columns={byPosition ? POSITION_COLUMNS : STAKE_COLUMNS} rows={rows} total={total} initialSort={{ key: 'label', dir: 'asc' }} />
    </TableCard>
  );
}

/** Sessions, positions or stakes as a table. `hands`: hands of the scope filters (only the cash game ones are tabulated). */
export function StatsTables({ hands, view }: { hands: HandRecord[]; view: TableView }) {
  const cash = useMemo(() => hands.filter(isCashHand), [hands]);
  if (!cash.length) {
    return (
      <Card>
        <EmptyState
          icon={Table2}
          title="Aucune main de cash game"
          description="Les tableaux portent sur le cash game : élargissez les filtres pour en inclure."
        />
      </Card>
    );
  }
  return view === 'sessions' ? <SessionsTable cash={cash} /> : <GroupTable cash={cash} view={view} />;
}
