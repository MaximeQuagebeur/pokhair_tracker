'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { NOTE_MAX_LENGTH, type PlayerNote } from '@/lib/annotations';
import { db, savePlayerNote } from '@/lib/db';
import { playerKey } from '@/lib/poker/players';
import type { Room } from '@/lib/poker/types';
import { cn } from '@/lib/utils';

const NOTE_SAVE_DELAY_MS = 600;
const editFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

/** Autosaved note; edits coming from another device replace the text when nothing is being typed. */
function NoteEditor({ room, name, note }: { room: Room; name: string; note: PlayerNote | undefined }) {
  const stored = note?.note ?? '';
  const [draft, setDraft] = useState(stored);
  const [saving, setSaving] = useState(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    void savePlayerNote(room, name, { note: text }).finally(() => setSaving(false));
  }, [room, name]);

  // Leaving the page saves what was typed.
  useEffect(() => flush, [flush]);
  useEffect(() => {
    if (pending.current === null) setDraft(stored);
  }, [stored]);

  return (
    <>
      <textarea
        value={draft}
        maxLength={NOTE_MAX_LENGTH}
        onChange={(e) => {
          setDraft(e.target.value);
          pending.current = e.target.value;
          setSaving(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, NOTE_SAVE_DELAY_MS);
        }}
        onBlur={flush}
        placeholder="Style de jeu, sizings, tells, spots à exploiter…"
        aria-label={`Note sur ${name}`}
        className="min-h-24 w-full flex-1 resize-none rounded-md bg-fill-quaternary px-3.5 py-2.5 text-body leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
      />
      <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
        {!saving && note?.note && <Check className="size-3.5 text-positive" />}
        {saving
          ? 'Enregistrement…'
          : note?.note
            ? `Enregistrée · modifiée le ${editFormat.format(note.updatedAt)}`
            : 'Enregistrement automatique'}
      </p>
    </>
  );
}

/** Free note on a player. Give it the player as `key`: each one has his own draft. */
export function NoteCard({ room, name, className }: { room: Room; name: string; className?: string }) {
  const key = playerKey(room, name);
  const note = useLiveQuery(() => db.playerNotes.get(key), [key]);
  return (
    <Card className={cn('flex min-w-0 flex-col gap-2 p-4', className)}>
      <h3 className="text-headline">Note</h3>
      <NoteEditor room={room} name={name} note={note} />
    </Card>
  );
}
