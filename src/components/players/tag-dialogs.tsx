'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { TAG_ICON_COMPONENTS, TagPill } from '@/components/players/tag-pill';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useHandTagging } from '@/hooks/use-hand-tags';
import { usePlayerNotes, usePlayerTags } from '@/hooks/use-player-annotations';
import {
  HAND_TAG_ICONS,
  PLAYER_TAG_ICONS,
  TAG_COLORS,
  TAG_ICONS,
  TAG_NAME_MAX_LENGTH,
  type PlayerTag,
  type TagColor,
  type TagIcon,
} from '@/lib/annotations';
import { deleteHandTag, deletePlayerTag, saveHandTag, savePlayerTag } from '@/lib/db';
import { cn } from '@/lib/utils';

const COLOR_IDS = Object.keys(TAG_COLORS) as TagColor[];
const labelClass = 'text-footnote font-semibold text-muted-foreground';

type TagInput = Pick<PlayerTag, 'name' | 'color' | 'icon'> & { id?: string };

/** What differs between the player tags and the hand tags. */
interface TagKind {
  icons: readonly TagIcon[];
  placeholder: string;
  empty: string;
  /** Singular / plural name of what carries the tags, for the usage count. */
  noun: readonly [string, string];
  save: (tag: TagInput) => Promise<string>;
  remove: (id: string) => Promise<void>;
}

const PLAYER_KIND: TagKind = {
  icons: PLAYER_TAG_ICONS,
  placeholder: 'Ex. Fish, Reg, Maniac…',
  empty: "Aucun tag pour l'instant. Créez-en pour classer les joueurs (fish, reg, maniac…).",
  noun: ['joueur', 'joueurs'],
  save: savePlayerTag,
  remove: deletePlayerTag,
};

const HAND_KIND: TagKind = {
  icons: HAND_TAG_ICONS,
  placeholder: 'Ex. À analyser, Bad beat, Bluff…',
  empty: "Aucun tag pour l'instant. Créez-en pour retrouver vos mains (à analyser, bad beat, bluff…).",
  noun: ['main', 'mains'],
  save: saveHandTag,
  remove: deleteHandTag,
};

interface TagFormProps {
  kind: TagKind;
  /** Edited tag; creation when absent. */
  tag?: PlayerTag;
  onSaved: (id: string) => void;
  onCancel: () => void;
}

function TagForm({ kind, tag, onSaved, onCancel }: TagFormProps) {
  const [name, setName] = useState(tag?.name ?? '');
  const [color, setColor] = useState<TagColor>(tag?.color ?? 'red');
  const [icon, setIcon] = useState<TagIcon>(tag?.icon ?? kind.icons[0]);
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();
  const selected = TAG_COLORS[color];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    setSaving(true);
    try {
      onSaved(await kind.save({ id: tag?.id, name: trimmed, color, icon }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5">
        <span className={labelClass}>Nom</span>
        <input
          autoFocus
          required
          value={name}
          maxLength={TAG_NAME_MAX_LENGTH}
          onChange={(e) => setName(e.target.value)}
          placeholder={kind.placeholder}
          className="h-11 rounded-xl bg-fill-quaternary px-3.5 text-body text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 md:h-9 md:rounded-lg"
        />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(labelClass, 'mb-2')}>Couleur</legend>
        <div className="flex flex-wrap gap-2.5">
          {COLOR_IDS.map((id) => (
            <button
              key={id}
              type="button"
              title={TAG_COLORS[id].label}
              aria-label={TAG_COLORS[id].label}
              aria-pressed={color === id}
              onClick={() => setColor(id)}
              className={cn(
                'flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-elevated transition-transform focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
                color === id ? 'ring-2 ring-foreground/70' : 'hover:scale-110',
              )}
              style={{ backgroundColor: TAG_COLORS[id].bg, color: TAG_COLORS[id].fg }}
            >
              {color === id && <Check className="size-4" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(labelClass, 'mb-2')}>Icône</legend>
        <div className="flex flex-wrap gap-2">
          {kind.icons.map((id) => {
            const Icon = TAG_ICON_COMPONENTS[id];
            const active = icon === id;
            return (
              <button
                key={id}
                type="button"
                title={TAG_ICONS[id]}
                aria-label={TAG_ICONS[id]}
                aria-pressed={active}
                onClick={() => setIcon(id)}
                className={cn(
                  'flex size-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
                  active ? '' : 'bg-fill-quaternary text-muted-foreground hover:bg-fill-tertiary hover:text-foreground',
                )}
                style={active ? { backgroundColor: selected.bg, color: selected.fg } : undefined}
              >
                <Icon className="size-5" />
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex items-center gap-3 rounded-xl bg-fill-quaternary px-3.5 py-3">
        <span className="text-footnote text-muted-foreground">Aperçu</span>
        <TagPill tag={{ name: trimmed || 'Nom du tag', color, icon }} size="md" />
      </div>
      <div className="flex justify-end gap-2 max-md:grid max-md:grid-cols-2">
        <Button type="button" variant="gray" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" variant="prominent" disabled={!trimmed || saving}>
          {tag ? 'Enregistrer' : 'Créer le tag'}
        </Button>
      </div>
    </form>
  );
}

/** A tag being edited, or `'new'` for one being created. */
export type TagTarget = PlayerTag | 'new';
export const tagEditorTitle = (target: TagTarget) => (target === 'new' ? 'Nouveau tag' : 'Modifier le tag');

interface EditorDialogProps {
  kind: TagKind;
  tag?: PlayerTag;
  onClose: () => void;
  onSaved?: (id: string) => void;
}

/** Creates or edits a single tag. */
function EditorDialog({ kind, tag, onClose, onSaved }: EditorDialogProps) {
  return (
    <Dialog title={tagEditorTitle(tag ?? 'new')} onClose={onClose}>
      <TagForm
        kind={kind}
        tag={tag}
        onCancel={onClose}
        onSaved={(id) => {
          onSaved?.(id);
          onClose();
        }}
      />
    </Dialog>
  );
}

interface TagListProps {
  kind: TagKind;
  tags: PlayerTag[];
  /** Number of players / hands carrying each tag. */
  usage: ReadonlyMap<string, number>;
  onEdit: (target: TagTarget) => void;
}

/** The tags with their usage, and the edit / delete / create actions. */
function TagList({ kind, tags, usage, onEdit }: TagListProps) {
  const noun = (count: number) => kind.noun[count > 1 ? 1 : 0];

  const remove = (tag: PlayerTag) => {
    const count = usage.get(tag.id) ?? 0;
    const carriers = count ? ` Il sera retiré de ${count} ${noun(count)}.` : '';
    if (window.confirm(`Supprimer le tag « ${tag.name} » ?${carriers}`)) void kind.remove(tag.id);
  };

  return (
    <>
      {tags.length ? (
        <ul className="overflow-hidden rounded-xl bg-fill-quaternary">
          {tags.map((t) => {
            const count = usage.get(t.id) ?? 0;
            return (
              <li key={t.id} className="flex items-center gap-1 border-b py-1.5 pl-3.5 pr-1.5 last:border-0">
                <TagPill tag={t} size="md" />
                <span className="flex-1 pr-2 text-right text-footnote tabular-nums text-muted-foreground">
                  {count} {noun(count)}
                </span>
                <Button variant="ghost" size="icon" onClick={() => onEdit(t)} aria-label={`Modifier ${t.name}`} title="Modifier">
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => remove(t)}
                  aria-label={`Supprimer ${t.name}`}
                  title="Supprimer"
                  className="hover:bg-negative/10 hover:text-negative"
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-subheadline text-muted-foreground">{kind.empty}</p>
      )}
      <Button variant="tinted" className="mt-4 w-full" onClick={() => onEdit('new')}>
        <Plus />
        Nouveau tag
      </Button>
    </>
  );
}

interface ManagerDialogProps {
  kind: TagKind;
  tags: PlayerTag[];
  usage: ReadonlyMap<string, number>;
  onClose: () => void;
}

/** Lists, edits and deletes the tags. */
function ManagerDialog({ kind, tags, usage, onClose }: ManagerDialogProps) {
  const [editing, setEditing] = useState<TagTarget | null>(null);
  return (
    <Dialog title={editing ? tagEditorTitle(editing) : 'Tags'} onClose={onClose}>
      {editing ? (
        <TagForm
          kind={kind}
          tag={editing === 'new' ? undefined : editing}
          onSaved={() => setEditing(null)}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <TagList kind={kind} tags={tags} usage={usage} onEdit={setEditing} />
      )}
    </Dialog>
  );
}

/** Creates or edits a single player tag. */
export function TagEditorDialog(props: Omit<EditorDialogProps, 'kind'>) {
  return <EditorDialog kind={PLAYER_KIND} {...props} />;
}

/** Lists, edits and deletes the player tags. */
export function TagManagerDialog({ onClose }: { onClose: () => void }) {
  const { tags } = usePlayerTags();
  const notes = usePlayerNotes();
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes.values()) if (n.tagId) counts.set(n.tagId, (counts.get(n.tagId) ?? 0) + 1);
    return counts;
  }, [notes]);
  return <ManagerDialog kind={PLAYER_KIND} tags={tags} usage={usage} onClose={onClose} />;
}

/** Form creating or editing a hand tag: the body of a dialog owned by the caller. */
export function HandTagForm(props: Omit<TagFormProps, 'kind'>) {
  return <TagForm kind={HAND_KIND} {...props} />;
}

/** The hand tags with their usage and the edit / delete / create actions: the body of a dialog owned by the caller. */
export function HandTagList({ onEdit }: { onEdit: (target: TagTarget) => void }) {
  const { tags, handCounts } = useHandTagging();
  return <TagList kind={HAND_KIND} tags={tags} usage={handCounts} onEdit={onEdit} />;
}

/** Lists, edits and deletes the hand tags. */
export function HandTagManagerDialog({ onClose }: { onClose: () => void }) {
  const { tags, handCounts } = useHandTagging();
  return <ManagerDialog kind={HAND_KIND} tags={tags} usage={handCounts} onClose={onClose} />;
}
