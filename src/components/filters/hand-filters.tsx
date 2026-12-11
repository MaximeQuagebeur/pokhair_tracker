'use client';

import { useMemo } from 'react';
import { Grid3x3, MapPin, Tag, Trophy } from 'lucide-react';
import { StartingHandsPicker } from '@/components/hands/StartingHandsPicker';
import { TAG_ICON_COMPONENTS } from '@/components/players/tag-pill';
import { choiceFilter, type FilterDef } from '@/components/ui/filters';
import type { useHandTagging } from '@/hooks/use-hand-tags';
import { TAG_COLORS, type PlayerTag } from '@/lib/annotations';
import {
  DEFAULT_HAND_FILTERS,
  ENDING_OPTIONS,
  PLAYERS_OPTIONS,
  POSITION_OPTIONS,
  POT_OPTIONS,
  PREFLOP_OPTIONS,
  RESULT_OPTIONS,
} from '@/lib/poker/hand-search';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

/** Icon of a tag in its colour, for menus. */
export function TagGlyph({ tag }: { tag: Pick<PlayerTag, 'color' | 'icon'> }) {
  const Icon = TAG_ICON_COMPONENTS[tag.icon];
  const color = TAG_COLORS[tag.color] ?? TAG_COLORS.gray;
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: color.bg, color: color.fg }}>
      <Icon className="size-3" strokeWidth={2.5} />
    </span>
  );
}

function startingHandsSummary(hands: string[]) {
  if (hands.length <= 3) return hands.join(', ');
  return `${hands.length} mains de départ`;
}

/**
 * Filters of the hand history only: the main ones as chips (position, result, starting hands, tag), the others in
 * "More filters". `tag`: the tag filter once deleted tags are ignored.
 */
export function useHandFilters(tagging: ReturnType<typeof useHandTagging>, tag: string) {
  const filters = useHandFilterStore((s) => s.filters);
  const setFilter = useHandFilterStore((s) => s.setFilter);

  return useMemo(() => {
    const primary: FilterDef[] = [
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
            <StartingHandsPicker fill={inPanel} value={filters.startingHands} onChange={(v) => setFilter('startingHands', v)} />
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
        // Nothing to filter on until a first tag exists.
        hidden: tagging.tags.length === 0,
      }),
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
  }, [filters, setFilter, tagging.tags, tagging.handCounts, tag]);
}
