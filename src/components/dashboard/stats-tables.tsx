'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Table2 } from 'lucide-react';
import { INFO } from '@/components/dashboard/stat-cards';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PopUpButton } from '@/components/ui/popover';
import { FloatingTip } from '@/components/ui/tooltip';
import { isCashHand, type DashboardStats } from '@/lib/poker/stats';
import {
  buildSessions,
  positionRows,
  SESSION_GAP_OPTIONS,
  stakeRows,
  totalRow,
  type GroupRow,
  type SessionRow,
} from '@/lib/poker/tables';
import type { HandRecord } from '@/lib/poker/types';
import { cn, formatAmount, formatNumber, signed, toneClass } from '@/lib/utils';

const startFormat = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

function formatDuration(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (ms <= 0) return '—';
  if (minutes < 1) return '< 1 min';
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
}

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
}

function StatsTable<R extends { key: string }>({ columns, rows, total, initialSort }: StatsTableProps<R>) {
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
          <tr className="border-b text-caption text-muted-foreground">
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
            <tr key={row.key} className="group/row border-b last:border-0 hover:bg-fill-quaternary">
              {columns.map((c, i) => (
                <td key={c.key} className={cn(cellClass(c, i), i === 0 && 'group-hover/row:shadow-[inset_0_0_0_100vmax_var(--fill-quaternary)]')}>
                  {c.cell(row)}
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

const SESSION_COLUMNS: Column<SessionRow>[] = [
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
  {
    key: 'duration',
    label: 'Durée',
    info: 'Temps entre la première et la dernière main de la session. Sur la ligne Total : temps de jeu, pauses exclues.',
    cell: (r) => formatDuration(r.durationMs),
    sortValue: (r) => r.durationMs,
  },
  handsColumn<SessionRow>(),
  ...resultColumns<SessionRow>(),
  {
    key: 'bbPerHour',
    label: 'bb/h',
    info: 'Gain moyen en big blinds par heure de jeu, entre la première et la dernière main de la session.',
    cell: (r) => <span className={toneClass(r.bbPerHour)}>{formatNumber(r.bbPerHour, 1)}</span>,
    sortValue: (r) => r.bbPerHour,
  },
  ...habitColumns<SessionRow>(),
];

const groupColumns = (label: string, info: string): Column<GroupRow>[] => [
  { key: 'label', label, info, text: true, cell: (r) => r.label, sortValue: (r) => r.order },
  handsColumn<GroupRow>(),
  ...resultColumns<GroupRow>(),
  ...habitColumns<GroupRow>(),
];
const POSITION_COLUMNS = groupColumns('Position', 'Place à la table, dans l’ordre de parole préflop.');
const STAKE_COLUMNS = groupColumns('Stake', 'Limite, blindes et taille de la table, des plus petites limites aux plus grandes.');

function TableCard({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4 max-md:px-4">
        <div className="min-w-0">
          <h2 className="text-headline">{title}</h2>
          {description && <p className="mt-0.5 text-footnote text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      <div className="border-t pb-1">{children}</div>
    </Card>
  );
}

interface StatsTablesProps {
  /** Hands of the dashboard filters (only the cash game ones are tabulated). */
  hands: HandRecord[];
  sessionGap: number;
  onSessionGapChange: (minutes: number) => void;
}

/** Sessions, positions and stakes as tables, for the hands selected by the dashboard filters. */
export function StatsTables({ hands, sessionGap, onSessionGapChange }: StatsTablesProps) {
  const cash = useMemo(() => hands.filter(isCashHand), [hands]);
  const sessions = useMemo(() => buildSessions(cash, sessionGap), [cash, sessionGap]);
  const positions = useMemo(() => positionRows(cash), [cash]);
  const stakes = useMemo(() => stakeRows(cash), [cash]);
  const total = useMemo(() => totalRow(cash), [cash]);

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

  const count = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 's' : ''}`;
  return (
    <div className="flex flex-col gap-4">
      <TableCard
        title="Sessions"
        description={`${count(sessions.rows.length, 'session')} · une pause de plus de ${sessionGap >= 60 ? `${sessionGap / 60} h` : `${sessionGap} min`} sépare deux sessions`}
        actions={
          <PopUpButton
            label="Pause entre deux sessions"
            prefix="Pause"
            size="sm"
            align="end"
            value={String(sessionGap)}
            options={SESSION_GAP_OPTIONS}
            onChange={(v) => onSessionGapChange(Number(v))}
          />
        }
      >
        <StatsTable columns={SESSION_COLUMNS} rows={sessions.rows} total={sessions.total} initialSort={{ key: 'start', dir: 'desc' }} />
      </TableCard>
      <TableCard title="Positions" description="Vos résultats et vos stats selon votre place à la table">
        <StatsTable columns={POSITION_COLUMNS} rows={positions} total={total} initialSort={{ key: 'label', dir: 'asc' }} />
      </TableCard>
      <TableCard title="Stakes" description="Une ligne par limite et par taille de table">
        <StatsTable columns={STAKE_COLUMNS} rows={stakes} total={total} initialSort={{ key: 'label', dir: 'asc' }} />
      </TableCard>
    </div>
  );
}
