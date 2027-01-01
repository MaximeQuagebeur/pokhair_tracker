'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { CalendarClock, Grid3x3, MapPin, Tag, Trophy, UserRound } from 'lucide-react';
import { PlayerPicker } from '@/components/filters/player-picker';
import { StartingHandsPicker } from '@/components/hands/StartingHandsPicker';
import { TAG_ICON_COMPONENTS } from '@/components/players/tag-pill';
import { choiceFilter, type FilterDef } from '@/components/ui/filters';
import type { useHandTagging } from '@/hooks/use-hand-tags';
import { TAG_COLORS, type PlayerTag } from '@/lib/annotations';
import type { RoomFilter } from '@/lib/poker/filters';
import {
  DEFAULT_HAND_FILTERS,
  ENDING_OPTIONS,
  PLAYERS_OPTIONS,
  POSITION_OPTIONS,
  POT_OPTIONS,
  PREFLOP_OPTIONS,
  RESULT_OPTIONS,
} from '@/lib/poker/hand-search';
import { parsePlayerKey } from '@/lib/poker/players';
import type { HandRecord } from '@/lib/poker/types';
import { cn } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

/** Icon of a tag in its colour, for menus. */
export function TagGlyph({ tag }: { tag: Pick<PlayerTag, 'color' | 'icon'> }) {
  const Icon = TAG_ICON_COMPONENTS[tag.icon];
  const color = TAG_COLORS[tag.color] ?? TAG_COLORS.gray;
  return (
    <span
      className="flex size-5 shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: color.bg, color: color.fg }}
    >
      <Icon className="size-3" strokeWidth={2.5} />
    </span>
  );
}

function startingHandsSummary(hands: string[]) {
  if (hands.length <= 3) return hands.join(', ');
  return `${hands.length} mains de départ`;
}

/**
 * Filters of the hand history only: the main ones as chips (position, result, starting hands, tag, player), the others in
 * "More filters". `tag`: the tag filter once deleted tags are ignored. `hands`, `room`: where the players come from.
 */
export function useHandFilters(tagging: ReturnType<typeof useHandTagging>, tag: string, hands: HandRecord[], room: RoomFilter) {
  const filters = useHandFilterStore((s) => s.filters);
  const setFilter = useHandFilterStore((s) => s.setFilter);

  return useMemo(() => {
    const opponent = filters.opponent ? parsePlayerKey(filters.opponent) : null;
    const { session } = filters;
    const primary: FilterDef[] = [
      {
        // Set from the sessions table: there is nothing to choose here, only to remove.
        kind: 'custom',
        id: 'session',
        label: 'Session',
        icon: CalendarClock,
        active: !!session,
        summary: session?.label ?? '',
        onClear: () => setFilter('session', null),
        render: (inPanel) => (
          <p className={cn('text-footnote text-muted-foreground', !inPanel && 'md:max-w-[17rem] md:p-3')}>
            Mains de cash game : <span className="font-semibold text-foreground">{session?.label}</span>. Pour en voir une autre, passez par l’onglet{' '}
            <Link href="/sessions/" className="text-primary hover:underline">
              Sessions
            </Link>
            .
          </p>
        ),
        hidden: !session,
      },
      choiceFilter({
        id: 'position',
        label: 'Position',
        icon: MapPin,
        value: filters.position,
        defaultValue: DEFAULT_HAND_FILTERS.position,
        options: POSITION_OPTIONS,
        onChange: (v) => setFilter('position', v),
        display: 'chips',
      }),
      choiceFilter({
        id: 'result',
        label: 'Résultat',
        icon: Trophy,
        value: filters.result,
        defaultValue: DEFAULT_HAND_FILTERS.result,
        options: RESULT_OPTIONS,
        onChange: (v) => setFilter('result', v),
      }),
      {
        kind: 'custom',
        id: 'startingHands',
        label: 'Mains de départ',
        icon: Grid3x3,
        active: filters.startingHands.length > 0,
        summary: startingHandsSummary(filters.startingHands),
        onClear: () => setFilter('startingHands', []),
        render: (inPanel) => (
          <div className={inPanel ? undefined : 'md:p-3'}>
            <StartingHandsPicker
              fill={inPanel}
              value={filters.startingHands}
              onChange={(v) => setFilter('startingHands', v)}
            />
          </div>
        ),
      },
      choiceFilter({
        id: 'tag',
        label: 'Tag',
        icon: Tag,
        value: tag,
        defaultValue: DEFAULT_HAND_FILTERS.tag,
        options: [
          { value: 'all', label: 'Tous les tags' },
          { value: 'none', label: 'Sans tag' },
          ...tagging.tags.map((t) => ({
            value: t.id,
            label: t.name,
            icon: <TagGlyph tag={t} />,
            detail: (tagging.handCounts.get(t.id) ?? 0).toLocaleString('fr-FR'),
          })),
        ],
        onChange: (v) => setFilter('tag', v),
        display: 'chips',
      }),
      {
        kind: 'custom',
        id: 'opponent',
        label: 'Joueur',
        icon: UserRound,
        active: !!opponent,
        summary: opponent?.name ?? '',
        onClear: () => setFilter('opponent', null),
        render: (inPanel, close) => (
          <PlayerPicker
            fill={inPanel}
            hands={hands}
            room={room}
            value={filters.opponent}
            onChange={(key) => {
              setFilter('opponent', key);
              close?.();
            }}
          />
        ),
      },
    ];
    const more: FilterDef[] = [
      choiceFilter({
        id: 'preflop',
        label: 'Situation préflop',
        value: filters.preflop,
        defaultValue: DEFAULT_HAND_FILTERS.preflop,
        options: PREFLOP_OPTIONS,
        onChange: (v) => setFilter('preflop', v),
      }),
      choiceFilter({
        id: 'ending',
        label: 'Fin de la main',
        value: filters.ending,
        defaultValue: DEFAULT_HAND_FILTERS.ending,
        options: ENDING_OPTIONS,
        onChange: (v) => setFilter('ending', v),
      }),
      choiceFilter({
        id: 'pot',
        label: 'Taille du pot',
        value: filters.pot,
        defaultValue: DEFAULT_HAND_FILTERS.pot,
        options: POT_OPTIONS,
        onChange: (v) => setFilter('pot', v),
        display: 'chips',
      }),
      choiceFilter({
        id: 'players',
        label: 'Joueurs dans le coup',
        value: filters.players,
        defaultValue: DEFAULT_HAND_FILTERS.players,
        options: PLAYERS_OPTIONS,
        onChange: (v) => setFilter('players', v),
      }),
    ];
    return { primary, more };
  }, [filters, setFilter, tagging.tags, tagging.handCounts, tag, hands, room]);
}
