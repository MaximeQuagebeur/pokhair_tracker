'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { FlaskConical } from 'lucide-react';
import { LabDirectory } from '@/components/lab/lab-directory';
import { LabWorkspace } from '@/components/lab/lab-workspace';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { db } from '@/lib/db';

function LabLoader({ id, draft }: { id: string; draft: boolean }) {
  const record = useLiveQuery(() => db.labs.get(id).then((lab) => lab ?? null), [id]);
  if (record === undefined) return null;
  if (record ? record.deleted : !draft) {
    return (
      <EmptyState icon={FlaskConical} title="Lab introuvable" description="Ce lab a été supprimé, ou n’est pas encore synchronisé sur cet appareil." className="py-24">
        <Link href="/lab/" className={buttonVariants({ variant: 'prominent' })}>
          Mes labs
        </Link>
      </EmptyState>
    );
  }
  return <LabWorkspace id={id} record={record} />;
}

/** List of labs; `?id=` opens one, `?new=` a blank one stored at its first edit (static export: no dynamic route). */
function LabView() {
  const params = useSearchParams();
  const draft = params.get('new');
  const id = params.get('id') ?? draft;
  return id ? <LabLoader key={id} id={id} draft={!!draft} /> : <LabDirectory />;
}

export default function LabPage() {
  return (
    <Suspense fallback={null}>
      <LabView />
    </Suspense>
  );
}
