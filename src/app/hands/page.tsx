'use client';

import { HandList } from '@/components/hands/HandList';
import { RoomSelect } from '@/components/layout/room-select';

export default function HandsPage() {
  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight max-md:text-[28px] max-md:font-bold">
            <span className="md:hidden">Mains</span>
            <span className="max-md:hidden">Historique des mains</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            <span className="md:hidden">Touchez une main pour la rejouer.</span>
            <span className="max-md:hidden">Filtrez vos mains et cliquez sur une ligne pour la rejouer.</span>
          </p>
        </div>
        <RoomSelect variant="pill" className="shrink-0 md:hidden" />
      </div>
      <HandList />
    </div>
  );
}
