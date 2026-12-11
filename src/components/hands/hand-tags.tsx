'use client';

import { useState } from 'react';
import { Check, Plus, Settings2, Tag } from 'lucide-react';
import { HandTagForm, HandTagList, tagEditorTitle, type TagTarget } from '@/components/players/tag-dialogs';
import { TagPill } from '@/components/players/tag-pill';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useHandTagging } from '@/hooks/use-hand-tags';
import type { HandTag } from '@/lib/annotations';
import { setHandTag } from '@/lib/db';
import { cn } from '@/lib/utils';

/** Pills of a hand's tags; the ones beyond `max` are folded into a "+N" chip. */
export function HandTagPills({ tags, max = 2, size = 'sm' }: { tags: readonly HandTag[]; max?: number; size?: 'sm' | 'md' }) {
  const hidden = tags.slice(max);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {tags.slice(0, max).map((t) => (
        <TagPill key={t.id} tag={t} size={size} />
      ))}
      {hidden.length > 0 && (
        <span
          title={hidden.map((t) => t.name).join(', ')}
          className={cn(
            'inline-flex shrink-0 items-center rounded-full bg-secondary px-2 font-semibold leading-none text-secondary-foreground',
            size === 'sm' ? 'h-5 text-[11px]' : 'h-7 text-xs',
          )}
        >
          +{hidden.length}
        </span>
      )}
    </span>
  );
}

/** `back`: where leaving the form leads to. */
type View = { name: 'assign' } | { name: 'manage' } | { name: 'form'; tag: TagTarget; back: 'assign' | 'manage' };

/**
 * Ticks the tags of a hand; also creates and manages the tags. The views swap inside one Dialog, so the focus
 * returns to what opened it when it closes.
 */
export function HandTagsDialog({ handId, onClose }: { handId: string; onClose: () => void }) {
  const { tags, idsByHand } = useHandTagging();
  const [view, setView] = useState<View>({ name: 'assign' });
  const active = new Set(idsByHand.get(handId));
  const leave = () => setView(view.name === 'form' && view.back === 'manage' ? { name: 'manage' } : { name: 'assign' });

  const title = view.name === 'assign' ? 'Tags de la main' : view.name === 'manage' ? 'Gérer les tags' : tagEditorTitle(view.tag);

  return (
    <Dialog title={title} onClose={view.name === 'assign' ? onClose : leave}>
      {view.name === 'form' ? (
        <HandTagForm
          tag={view.tag === 'new' ? undefined : view.tag}
          onCancel={leave}
          onSaved={(id) => {
            // A tag created from the hand's own dialog is put on the hand straight away.
            if (view.tag === 'new' && view.back === 'assign') void setHandTag(handId, id, true);
            leave();
          }}
        />
      ) : view.name === 'manage' ? (
        <HandTagList onEdit={(tag) => setView({ name: 'form', tag, back: 'manage' })} />
      ) : (
        <>
          {tags.length ? (
            <ul className="flex flex-col gap-0.5">
              {tags.map((t) => {
                const on = active.has(t.id);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => void setHandTag(handId, t.id, !on)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      <TagPill tag={t} size="md" />
                      <span
                        className={cn(
                          'ml-auto flex size-5 shrink-0 items-center justify-center rounded border',
                          on ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                        )}
                      >
                        {on && <Check className="size-3.5" strokeWidth={3} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Aucun tag pour l&apos;instant. Créez-en un pour retrouver vos mains plus tard (à analyser, bad beat, bluff…).
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <Button className="flex-1" onClick={() => setView({ name: 'form', tag: 'new', back: 'assign' })}>
              <Plus />
              Nouveau tag
            </Button>
            {tags.length > 0 && (
              <Button variant="outline" onClick={() => setView({ name: 'manage' })}>
                <Settings2 />
                Gérer
              </Button>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}

/** Replayer header control: the hand's tags and a button opening the tag dialog. */
export function HandTagsControl({ handId, compact }: { handId: string; compact?: boolean }) {
  const { byId, idsByHand } = useHandTagging();
  const [open, setOpen] = useState(false);
  const tags = (idsByHand.get(handId) ?? []).flatMap((id) => byId.get(id) ?? []);

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Taguer la main"
          className="relative flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition active:scale-90 active:bg-accent"
        >
          <Tag className="size-5" />
          {tags.length > 0 && (
            <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {tags.length}
            </span>
          )}
        </button>
      ) : (
        <>
          {tags.length > 0 && <HandTagPills tags={tags} max={3} />}
          <Button variant="outline" size="sm" onClick={() => setOpen(true)} title="Taguer cette main">
            <Tag />
            {tags.length ? 'Tags' : 'Taguer'}
          </Button>
        </>
      )}
      {open && <HandTagsDialog handId={handId} onClose={() => setOpen(false)} />}
    </>
  );
}
