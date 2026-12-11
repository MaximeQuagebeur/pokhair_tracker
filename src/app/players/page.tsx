'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { PlayerDetail } from '@/components/players/player-detail';
import { PlayerDirectory } from '@/components/players/player-directory';
import { db } from '@/lib/db';
import { parsePlayerKey } from '@/lib/poker/players';

/** Player directory; `?id=<room>:<name>` opens a player's profile (static export: no dynamic route). */
function PlayersView() {
  const id = useSearchParams().get('id');
  const player = id ? parsePlayerKey(id) : null;
  const hands = useLiveQuery(() => db.hands.toArray(), []);
  return player ? (
    <PlayerDetail key={id} room={player.room} name={player.name} hands={hands} />
  ) : (
    <PlayerDirectory hands={hands} />
  );
}

export default function PlayersPage() {
  return (
    <Suspense fallback={null}>
      <PlayersView />
    </Suspense>
  );
}
