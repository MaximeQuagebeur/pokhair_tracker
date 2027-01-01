'use client';

import { useState } from 'react';
import { NoHands, NoMatch } from '@/components/dashboard/empty-results';
import { StatsTables, TABLE_VIEWS, type TableView } from '@/components/dashboard/stats-tables';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { Card } from '@/components/ui/card';
import { FilterBar } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs } from '@/components/ui/tabs';
import { useScopedHands } from '@/hooks/use-results';

/** Cash game results by session (or period), by position or by stake. */
export default function SessionsPage() {
  const { room, filters, resetScope, hands, loaded, isEmpty, isFilteredOut } = useScopedHands({ lastHands: false });
  const [view, setView] = useState<TableView>('sessions');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Sessions"
        subtitle={ROOM_LABELS[room]}
        back={{ href: '/dashboard/', label: 'Dashboard' }}
        actions={<RoomSelect variant="pill" className="md:hidden" />}
      />
      {isEmpty ? (
        <NoHands />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs aria-label="Tableau" value={view} options={TABLE_VIEWS} onChange={setView} />
            <FilterBar filters={filters} onReset={resetScope} />
          </div>
          {isFilteredOut ? (
            <Card>
              <NoMatch onReset={resetScope} />
            </Card>
          ) : (
            loaded && <StatsTables hands={hands} view={view} />
          )}
        </>
      )}
    </div>
  );
}
