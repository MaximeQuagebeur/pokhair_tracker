'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { ROOM_LABELS } from '@/components/layout/room-select';
import { SearchField } from '@/components/ui/search-field';
import type { RoomFilter } from '@/lib/poker/filters';
import { aggregatePlayers, playerRows, searchPlayers, sortPlayers } from '@/lib/poker/players';
import type { HandRecord } from '@/lib/poker/types';
import { cn } from '@/lib/utils';

/** Players listed at once: beyond, typing narrows the list. */
const MAX_LISTED = 50;

interface PlayerPickerProps {
  hands: HandRecord[];
  room: RoomFilter;
  /** Directory key of the selected player. */
  value: string | null;
  onChange: (key: string | null) => void;
  /** Within a filter panel: fluid, without its own padding. */
  fill?: boolean;
}

/** Search by name among the players met, those played the most first. Enter picks the first one. */
export function PlayerPicker({ hands, room, value, onChange, fill }: PlayerPickerProps) {
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query);
  const players = useMemo(() => sortPlayers(playerRows(aggregatePlayers(hands, { room })), 'hands', 'desc'), [hands, room]);
  const found = useMemo(() => searchPlayers(players, search), [players, search]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // The list may lag behind the last key typed.
        const [first] = searchPlayers(players, query);
        if (query.trim() && first) onChange(first.summary.key);
      }}
      className={cn('flex flex-col gap-2', !fill && 'md:w-72 md:p-2')}
    >
      <SearchField autoFocus={!fill} value={query} onChange={setQuery} placeholder="Rechercher un joueur" />
      <ul aria-label="Joueurs" className={cn('overflow-y-auto overscroll-contain', fill ? 'max-h-52' : 'max-h-72 max-md:max-h-[50dvh]')}>
        {found.slice(0, MAX_LISTED).map(({ summary: { key, name, room: playerRoom, hands: played } }) => {
          const selected = key === value;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(selected ? null : key)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-footnote transition-colors hover:bg-fill-tertiary focus-visible:bg-fill-tertiary focus-visible:outline-none max-md:min-h-11 max-md:text-subheadline',
                  selected && 'text-primary',
                )}
              >
                <span className="min-w-0 truncate font-medium">{name}</span>
                {room === 'all' && <span className="shrink-0 text-caption text-tertiary">{ROOM_LABELS[playerRoom]}</span>}
                <span className="ml-auto shrink-0 text-caption tabular-nums text-muted-foreground">
                  {played.toLocaleString('fr-FR')} main{played > 1 ? 's' : ''}
                </span>
                {selected && <Check className="size-3.5 shrink-0" strokeWidth={3} />}
              </button>
            </li>
          );
        })}
      </ul>
      {found.length === 0 && <p className="pb-2 text-center text-footnote text-muted-foreground">Aucun joueur trouvé.</p>}
      {found.length > MAX_LISTED && (
        <p className="px-2 text-caption text-tertiary">{(found.length - MAX_LISTED).toLocaleString('fr-FR')} autres joueurs : précisez la recherche.</p>
      )}
    </form>
  );
}
