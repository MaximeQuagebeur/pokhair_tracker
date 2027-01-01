'use client';

import { useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRouter } from 'next/navigation';
import { Ellipsis, FlaskConical, ListChecks, ListPlus, Tag } from 'lucide-react';
import { readRake } from '@/components/lab/lab-prefs';
import { Button } from '@/components/ui/button';
import { ActionMenu } from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import { setLabQueued, useLabQueued } from '@/hooks/use-lab-queue';
import { fetchHandText, isCloudWeb } from '@/lib/cloud/client';
import { db, saveLab } from '@/lib/db';
import { isHoldem, labFromReplay } from '@/lib/lab/import';
import { packLab } from '@/lib/lab/state';
import { buildReplay } from '@/lib/poker/actionEngine';
import type { HandRecord } from '@/lib/poker/types';
import { cn } from '@/lib/utils';

/** Creates a lab from a raw hand history and returns its id; throws with a readable message. */
export async function createLabFromText(text: string, handId: string | null) {
  const replay = buildReplay(text);
  if (!replay) throw new Error('historique illisible');
  const result = labFromReplay(replay, readRake());
  if (!result.ok) throw new Error(result.error);
  const id = crypto.randomUUID();
  await saveLab(id, { data: packLab(result.state), handId });
  return { id, partial: result.played < result.total ? `${result.played} actions sur ${result.total}` : null };
}

/** Opens the lab of a hand, created the first time. The hand then leaves the "Mains à lab" list. */
export function useSendToLab() {
  const router = useRouter();
  // Labs without a hand have a null `handId`, which IndexedDB leaves out of the index.
  const labs = useLiveQuery(() => db.labs.where('handId').above('').toArray(), []);
  const labOf = useMemo(() => {
    const sorted = (labs ?? []).filter((lab) => !lab.deleted).sort((a, b) => a.updatedAt - b.updatedAt);
    return new Map(sorted.map((lab) => [lab.handId!, lab.id]));
  }, [labs]);

  const send = useCallback(
    async (hand: HandRecord) => {
      const existing = labOf.get(hand.id);
      if (existing) {
        await setLabQueued(hand.id, false);
        return router.push(`/lab/?id=${existing}`);
      }
      try {
        const text = (await db.handTexts.get(hand.id)) ?? (isCloudWeb() ? await fetchHandText(hand.id) : null);
        if (!text) throw new Error('historique brut indisponible');
        const { id, partial } = await createLabFromText(text.text, hand.id);
        await setLabQueued(hand.id, false);
        if (partial) toast(`Import partiel : ${partial}`, 'error');
        router.push(`/lab/?id=${id}`);
      } catch (err) {
        toast(`Envoi au Lab impossible : ${(err as Error).message}`, 'error');
      }
    },
    [labOf, router],
  );
  return { labOf, send };
}

export const labActionLabel = (hand: HandRecord, existing: boolean) =>
  !isHoldem(hand.heroCards) ? 'Le Lab ne gère que le Hold’em' : existing ? 'Ouvrir le lab de cette main' : 'Envoyer cette main au Lab';

export const queueLabel = (queued: boolean) => (queued ? 'Retirer des mains à lab' : 'Ajouter aux mains à lab');

function toggleQueue(handId: string, queued: boolean) {
  void setLabQueued(handId, !queued).then(() => toast(queued ? 'Main retirée des mains à lab' : 'Main ajoutée aux mains à lab'));
}

/** `dense`: shorter label under the 2xl breakpoint. */
export function SendToLabButton({ hand, dense, className }: { hand: HandRecord; dense?: boolean; className?: string }) {
  const { labOf, send } = useSendToLab();
  const [sending, setSending] = useState(false);
  const existing = labOf.has(hand.id);
  const label = labActionLabel(hand, existing);
  return (
    <Button
      variant="tinted"
      size="sm"
      onClick={() => {
        setSending(true);
        void send(hand).finally(() => setSending(false));
      }}
      disabled={sending || !isHoldem(hand.heroCards)}
      aria-label={label}
      title={label}
      className={className}
    >
      <FlaskConical />
      <span>
        {existing ? 'Ouvrir' : 'Envoyer'}
        <span className={cn(dense && 'max-2xl:hidden')}>{existing ? ' le lab' : ' au Lab'}</span>
      </span>
    </Button>
  );
}

/** Replayer controls: study the hand now, or set it aside for later. */
export function HandLabControls({ hand, dense, className }: { hand: HandRecord; dense?: boolean; className?: string }) {
  const queued = useLabQueued(hand.id);
  return (
    <span className={cn('flex items-center gap-1', className)}>
      <SendToLabButton hand={hand} dense={dense} />
      <Button
        variant="gray"
        size="sm"
        onClick={() => toggleQueue(hand.id, queued)}
        disabled={!isHoldem(hand.heroCards)}
        aria-pressed={queued}
        aria-label={queueLabel(queued)}
        title={queueLabel(queued)}
        className={cn(queued && 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/20')}
      >
        {queued ? <ListChecks /> : <ListPlus />}
        Main à lab
      </Button>
    </span>
  );
}

/** Same actions in a menu, for the phone replayer. */
export function HandLabMenu({ hand }: { hand: HandRecord }) {
  const { labOf, send } = useSendToLab();
  const queued = useLabQueued(hand.id);
  const existing = labOf.has(hand.id);
  const disabled = !isHoldem(hand.heroCards);
  return (
    <ActionMenu
      label="Le Lab"
      className={cn('size-10 rounded-full border-transparent bg-transparent', existing || queued ? 'text-primary' : 'text-muted-foreground')}
      actions={[
        { label: existing ? 'Ouvrir le lab' : 'Envoyer au Lab', icon: <FlaskConical />, onSelect: () => void send(hand), disabled },
        { label: queueLabel(queued), icon: queued ? <ListChecks /> : <ListPlus />, onSelect: () => toggleQueue(hand.id, queued), disabled },
      ]}
    >
      <FlaskConical />
    </ActionMenu>
  );
}

/** Menu of a row of the history table: study the hand later, tag it. Shown on hover. */
export function HandRowMenu({ hand, queued, onTag }: { hand: HandRecord; queued: boolean; onTag: () => void }) {
  return (
    <ActionMenu
      label="Actions sur la main"
      className="size-7 border-transparent bg-transparent text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 aria-expanded:opacity-100"
      actions={[
        {
          label: queueLabel(queued),
          icon: queued ? <ListChecks /> : <ListPlus />,
          onSelect: () => toggleQueue(hand.id, queued),
          disabled: !isHoldem(hand.heroCards),
        },
        { label: 'Taguer la main', icon: <Tag />, onSelect: onTag },
      ]}
    >
      <Ellipsis />
    </ActionMenu>
  );
}
