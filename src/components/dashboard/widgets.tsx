'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, CalendarDays, Clock, FlaskConical, Flame, ListTodo, Trophy, type LucideIcon } from 'lucide-react';
import { FillList } from '@/components/dashboard/fill-list';
import { HabitStats } from '@/components/dashboard/stat-cards';
import { MiniCard } from '@/components/hands/PlayingCard';
import { Card } from '@/components/ui/card';
import { useLabQueueHands } from '@/hooks/use-lab-queue';
import { sessionLabel, useOpenSession } from '@/hooks/use-open-session';
import { useReplayHand } from '@/hooks/use-replay-hand';
import { db } from '@/lib/db';
import { summarizeLab } from '@/lib/lab/summary';
import type { ActivityCalendar, ActivityDay } from '@/lib/poker/activity';
import type { DashboardStats } from '@/lib/poker/stats';
import { sessionRecords, type SessionRow, type SessionTable } from '@/lib/poker/tables';
import { cn, formatAmount, formatDuration, formatStake, signed, toneClass } from '@/lib/utils';
import { useScopeStore } from '@/stores/useScopeStore';

const MIN_SESSIONS = 5;
const MIN_ROWS = 3;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const hoveredDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
const plural = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 's' : ''}`;
const ROW = 'flex w-full items-center gap-3 px-4 py-1.5 text-left transition-colors hover:bg-fill-quaternary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40';

function Widget({ title, more, children, className }: { title: ReactNode; more?: { href: string; label: string }; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('flex min-w-0 flex-col', className)}>
      <div className="flex min-h-11 items-center justify-between gap-3 px-4">
        <h2 className="text-headline">{title}</h2>
        {more && (
          <Link
            href={more.href}
            className="group flex items-center gap-1 rounded text-footnote text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            {more.label}
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
      {children}
    </Card>
  );
}

function WidgetEmpty({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-6 pt-3 text-center text-footnote text-muted-foreground">
      <Icon className="size-6 text-tertiary" strokeWidth={1.5} aria-hidden />
      <p className="max-w-xs">{children}</p>
    </div>
  );
}

/** Cash game sessions of the room, latest first. */
export function LatestSessions({ sessions }: { sessions: SessionTable }) {
  const openSession = useOpenSession();
  const open = ({ start, end }: SessionRow) => {
    // This list ignores the shared filters: left on, they could hide the hands of the session.
    useScopeStore.getState().setScope({ date: 'all', from: '', to: '', game: 'all', limit: 'all' });
    openSession({ start, end, label: sessionLabel(start, end) });
  };
  const latest = [...sessions.rows].reverse();
  return (
    <Widget title="Dernières sessions" more={{ href: '/sessions/', label: 'Voir plus' }}>
      {latest.length ? (
        <FillList items={latest} keyOf={(session) => session.key} rowHeight={42} minRows={MIN_SESSIONS}>
          {(session) => (
            <button type="button" onClick={() => open(session)} title="Voir les mains" className={cn(ROW, 'h-full gap-4')}>
              <span className="w-14 shrink-0 text-footnote font-medium">{dayFormat.format(session.start)}</span>
              <span className="min-w-0 flex-1 text-caption text-muted-foreground">
                <span className="block truncate">
                  {plural(session.tables, 'table')} · {formatDuration(session.durationMs)}
                </span>
                <span className="block truncate">{plural(session.stats.hands, 'main')}</span>
              </span>
              <span className={cn('shrink-0 text-callout font-semibold tabular-nums', toneClass(session.stats.net))}>
                {signed(formatAmount(session.stats.net, 'eur'), session.stats.net)}
              </span>
            </button>
          )}
        </FillList>
      ) : (
        <WidgetEmpty icon={Clock}>Aucune session de cash game.</WidgetEmpty>
      )}
    </Widget>
  );
}

export function Records({ sessions, handsThisMonth }: { sessions: SessionTable; handsThisMonth: number }) {
  const { best, winStreak } = sessionRecords(sessions.rows);
  const netPerHour = sessions.total?.netPerHour ?? null;
  const rows: { icon: LucideIcon; label: string; value: string; tone?: number | null }[] = [
    { icon: Trophy, label: 'Meilleure session', value: best ? `${dayFormat.format(best.start)} · ${signed(formatAmount(best.stats.net, 'eur'), best.stats.net)}` : '—', tone: best?.stats.net },
    { icon: Clock, label: 'Net / h', value: netPerHour === null ? '—' : signed(formatAmount(netPerHour, 'eur'), netPerHour), tone: netPerHour },
    { icon: Flame, label: 'Sessions gagnantes d’affilée', value: winStreak.toLocaleString('fr-FR') },
    { icon: CalendarDays, label: 'Volume ce mois-ci', value: plural(handsThisMonth, 'main') },
  ];
  return (
    <Widget title="Records">
      <dl className="px-4 pb-2 text-footnote">
        {rows.map(({ icon: Icon, label, value, tone }) => (
          <div key={label} className="flex items-center gap-2.5 border-t py-2">
            <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <dt className="min-w-0 flex-1 truncate text-muted-foreground">{label}</dt>
            <dd className={cn('shrink-0 font-semibold tabular-nums', toneClass(tone))}>{value}</dd>
          </div>
        ))}
      </dl>
    </Widget>
  );
}

/** Playing habits over the hands selected by the filters of the results. */
export function HabitsWidget({ stats, className }: { stats: DashboardStats; className?: string }) {
  return (
    <Widget title="Stats principales" more={{ href: '/stats/', label: 'Voir plus' }} className={className}>
      <HabitStats stats={stats} />
    </Widget>
  );
}

/** Hands set aside to be studied. */
export function LabQueueWidget({ className }: { className?: string }) {
  const hands = useLabQueueHands();
  const replay = useReplayHand();
  return (
    <Widget title="Mains à lab" more={{ href: '/lab/queue/', label: hands?.length ? `Tout voir (${hands.length})` : 'Tout voir' }} className={className}>
      {hands?.length ? (
        <FillList items={hands} keyOf={(hand) => hand.id} rowHeight={38} minRows={MIN_ROWS}>
          {(hand) => (
            <button type="button" onClick={() => replay(hand)} title="Revoir la main dans le replayer" className={ROW}>
              <span className="flex min-w-[62px] gap-0.5">
                {hand.heroCards.map((card) => (
                  <MiniCard key={card} card={card} />
                ))}
              </span>
              <span className="w-8 shrink-0 text-caption font-semibold text-muted-foreground">{hand.heroPosition ?? '—'}</span>
              <span className="min-w-0 flex-1 truncate text-caption text-muted-foreground">
                {hand.limit} · {dayFormat.format(hand.timestamp)}
              </span>
              <span className={cn('shrink-0 text-footnote font-semibold tabular-nums', toneClass(hand.net))}>
                {signed(formatStake(hand.net, hand.gameType === 'cash'), hand.net)}
              </span>
            </button>
          )}
        </FillList>
      ) : (
        hands && <WidgetEmpty icon={ListTodo}>Aucune main à lab. Ajoutez-en depuis l’historique ou le replayer.</WidgetEmpty>
      )}
    </Widget>
  );
}

/** Labs edited last. */
export function LatestLabs({ className }: { className?: string }) {
  const labs = useLiveQuery(
    async () => (await db.labs.toArray()).filter((lab) => !lab.deleted).sort((a, b) => b.updatedAt - a.updatedAt),
    [],
  );
  return (
    <Widget title="Mes derniers labs" more={{ href: '/lab/', label: 'Tout voir' }} className={className}>
      {labs?.length ? (
        <FillList items={labs} keyOf={(lab) => lab.id} rowHeight={44} minRows={MIN_ROWS}>
          {(lab) => {
            const { hero, board, title } = summarizeLab(lab.data);
            return (
              <Link href={`/lab/?id=${lab.id}`} className={ROW}>
                <span className="flex min-w-[62px] gap-0.5">{hero.length ? hero.map((card) => <MiniCard key={card} card={card} />) : <FlaskConical className="size-4 text-tertiary" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-footnote font-medium">{lab.name || title}</span>
                  <span className="block truncate text-caption text-muted-foreground">
                    {['Préflop', 'Flop', 'Turn', 'River'][Math.max(0, board.length - 2)]} · modifié le {dayFormat.format(lab.updatedAt)}
                  </span>
                </span>
              </Link>
            );
          }}
        </FillList>
      ) : (
        labs && <WidgetEmpty icon={FlaskConical}>Aucun lab. Envoyez une main au Lab ou construisez un spot.</WidgetEmpty>
      )}
    </Widget>
  );
}

const LEVELS = ['bg-fill-tertiary', 'bg-primary/25', 'bg-primary/50', 'bg-primary/75', 'bg-primary'];
/** Days played over the last months, one square per day; the title details the day under the pointer. */
export function ActivityWidget({ activity }: { activity: ActivityCalendar }) {
  const [hovered, setHovered] = useState<ActivityDay | null>(null);
  const { weeks, handsThisMonth, streak, activeDays } = activity;
  const monthOf = (week: number) => {
    const day = weeks[week]?.[0];
    return day ? new Date(day.time).getMonth() : -1;
  };
  return (
    <Widget
      title={
        hovered ? (
          <>
            {hovered.hands ? plural(hovered.hands, 'main') : 'Pas joué'}
            <span className="ml-1.5 font-normal text-muted-foreground">{hoveredDay.format(hovered.time)}</span>
          </>
        ) : (
          'Activité'
        )
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4">
        <p className="text-footnote text-muted-foreground">
          <span className="mr-1 text-title-1 tabular-nums text-foreground">{handsThisMonth.toLocaleString('fr-FR')}</span> main{handsThisMonth > 1 ? 's' : ''} ce mois-ci
        </p>
        <p className="text-caption text-muted-foreground">
          {streak ? `Série en cours : ${plural(streak, 'jour')}` : 'Pas de série en cours'} · {plural(activeDays, 'jour')} actif{activeDays > 1 ? 's' : ''} en 6 mois
        </p>
      </div>
      <div className="px-4 pb-3 pt-3">
        <div className="flex gap-1.5">
          <div className="grid shrink-0 grid-rows-7 gap-[2px] pt-[18px] text-[9px] leading-none text-muted-foreground" aria-hidden>
            {['lun.', '', 'mer.', '', 'ven.', '', ''].map((label, i) => (
              <span key={i} className="flex items-center">
                {label}
              </span>
            ))}
          </div>
          <div role="img" aria-label={`${plural(activeDays, 'jour')} de jeu en 6 mois`} onPointerLeave={() => setHovered(null)} className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-[2px]">
            {weeks.map((week, w) => {
              // The name goes on the first full week of the month, when the next name leaves it enough room.
              const named = monthOf(w) !== monthOf(w - 1) && monthOf(w) === monthOf(w + 2);
              return (
                <div key={w} className="flex min-w-0 flex-col gap-[2px]">
                  <span className="h-4 whitespace-nowrap text-[9px] leading-none text-muted-foreground">{named && monthFormat.format(week[0]!.time)}</span>
                  {week.map((day, d) => (
                    <span
                      key={d}
                      onPointerEnter={() => setHovered(day)}
                      className={cn('aspect-square rounded-[2px]', day && LEVELS[day.level], day && hovered?.time === day.time && 'outline outline-1 outline-foreground')}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        <p className="mt-2 flex items-center justify-end gap-1 text-[10px] text-muted-foreground" aria-hidden>
          Moins
          {LEVELS.map((level) => (
            <span key={level} className={cn('size-2.5 rounded-[2px]', level)} />
          ))}
          Plus
        </p>
      </div>
    </Widget>
  );
}
