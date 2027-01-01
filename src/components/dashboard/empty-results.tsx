import Link from 'next/link';
import { ChartLine, SearchX, Settings } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

/** Nothing imported yet. */
export function NoHands() {
  return (
    <Card>
      <EmptyState
        icon={ChartLine}
        title="Aucune main importée"
        description="Choisissez votre dossier d'historique Winamax ou Betclic dans les réglages pour voir vos statistiques."
      >
        <Link href="/settings/" className={buttonVariants({ variant: 'prominent' })}>
          <Settings />
          Ouvrir les réglages
        </Link>
      </EmptyState>
    </Card>
  );
}

/** The filters leave no hand. */
export function NoMatch({ onReset }: { onReset: () => void }) {
  return (
    <EmptyState icon={SearchX} title="Aucun résultat" description="Aucune main ne correspond à ces filtres.">
      <Button variant="tinted" onClick={onReset}>
        Réinitialiser les filtres
      </Button>
    </EmptyState>
  );
}
