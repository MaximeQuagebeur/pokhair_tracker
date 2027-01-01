'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { PlayerDirectory } from '@/components/players/player-directory';
import { db } from '@/lib/db';

/** Player directory; `?player=<room>:<name>` opens the side panel of a player (static export: no dynamic route). */
function PlayersView() {
  const openKey = useSearchParams().get('player');
  const hands = useLiveQuery(() => db.hands.toArray(), []);
  return <PlayerDirectory hands={hands} openKey={openKey} />;
}

export default function PlayersPage() {
  return (
    <Suspense fallback={null}>
      <PlayersView />
    </Suspense>
  );
}
