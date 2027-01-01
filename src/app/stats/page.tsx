'use client';

import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { NoHands, NoMatch } from '@/components/dashboard/empty-results';
import { StatGridLegend, StatGridTable } from '@/components/dashboard/stat-grid-table';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterBar } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs } from '@/components/ui/tabs';
import { useScopedHands } from '@/hooks/use-results';
import { filterHands } from '@/lib/poker/filters';
import { buildGrid, isSixMax, tallyField, tallyHero, type GridTab } from '@/lib/poker/stat-grid';

const TABS: { value: GridTab; label: string }[] = [
  { value: 'preflop', label: 'Préflop' },
  { value: 'postflop', label: 'Postflop' },
];

/** Every preflop / postflop frequency of the hero at 6-max tables, compared with the opponents met there. */
export default function StatsPage() {
  const { room, scope, limit, filters, resetScope, hands, roomHands, loaded, isEmpty, isFilteredOut } = useScopedHands();
  const [tab, setTab] = useState<GridTab>('preflop');
  const { game } = scope;

  const sixMax = useMemo(() => hands.filter(isSixMax), [hands]);
  const hero = useMemo(() => tallyHero(sixMax), [sixMax]);
  // The reference does not depend on the period: a single evening would leave nobody to compare with.
  const field = useMemo(
    () => tallyField(filterHands(roomHands, { date: 'all', game, limit, room }).filter(isSixMax)),
    [roomHands, game, limit, room],
  );
  const groups = useMemo(() => buildGrid(tab, hero, field), [tab, hero, field]);

  return (
    // Desktop: fills the window (the bottom padding of the page is given back).
    <div className="flex flex-col gap-4 md:-mb-5 md:h-[calc(100dvh-2.5rem)]">
      <PageHeader
        title="Statistiques"
        subtitle={loaded && !isEmpty ? `${ROOM_LABELS[room]} · ${hero.hands.toLocaleString('fr-FR')} mains en 6-max` : ROOM_LABELS[room]}
        back={{ href: '/dashboard/', label: 'Dashboard' }}
        actions={<RoomSelect variant="pill" className="md:hidden" />}
      />
      {isEmpty ? (
        <NoHands />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs aria-label="Partie du coup" value={tab} options={TABS} onChange={setTab} />
            <FilterBar filters={filters} onReset={resetScope} />
          </div>
          {isFilteredOut ? (
            <Card>
              <NoMatch onReset={resetScope} />
            </Card>
          ) : (
            loaded &&
            (hero.hands ? (
              <>
                <StatGridTable tab={tab} groups={groups} />
                <StatGridLegend opponents={field.length} />
              </>
            ) : (
              <Card>
                {sixMax.length ? (
                  <EmptyState
                    icon={Users}
                    title="Historiques à relire"
                    description="Ces mains ont été importées avant l’ajout des statistiques détaillées. Elles apparaîtront ici après la prochaine synchronisation de vos historiques sur l’ordinateur."
                  />
                ) : (
                  <EmptyState icon={Users} title="Aucune main en 6-max" description="Seules les mains à 4, 5 ou 6 joueurs sont comptées ici." />
                )}
              </Card>
            ))
          )}
        </>
      )}
    </div>
  );
}
