'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRouter } from 'next/navigation';
import { ClipboardPaste, Copy, Ellipsis, FlaskConical, ListTodo, NotebookPen, Pencil, Plus, Scale, SearchX, Trash2 } from 'lucide-react';
import { MiniCard } from '@/components/hands/PlayingCard';
import { DeleteLabDialog, ImportTextDialog, RenameLabDialog } from '@/components/lab/lab-dialogs';
import { createLabFromText } from '@/components/lab/send-to-lab';
import { useNewLab } from '@/components/lab/use-new-lab';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { ActionMenu } from '@/components/ui/popover';
import { SearchField } from '@/components/ui/search-field';
import { toast } from '@/components/ui/toast';
import { useLabQueue } from '@/hooks/use-lab-queue';
import { db, deleteLab, saveLab } from '@/lib/db';
import { summarizeLab } from '@/lib/lab/summary';
import type { LabRecord } from '@/lib/lab/types';
import { buildReplay } from '@/lib/poker/actionEngine';
import type { HandRecord } from '@/lib/poker/types';
import { cn, formatStake, signed, toneClass } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

interface LabItem {
  lab: LabRecord;
  hand: HandRecord | undefined;
  summary: ReturnType<typeof summarizeLab>;
  title: string;
  note: string;
  search: string;
}

/** Every lab, most recently edited first. */
export function LabDirectory() {
  const router = useRouter();
  const newLab = useNewLab();
  const queue = useLabQueue();
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState<LabItem | null>(null);
  const [deleting, setDeleting] = useState<LabItem | null>(null);
  const stored = useLiveQuery(async () => {
    const labs = (await db.labs.toArray()).filter((lab) => !lab.deleted);
    const hands = await db.hands.bulkGet(labs.map((lab) => lab.handId ?? ''));
    return labs.map((lab, i) => ({ lab, hand: hands[i] })).sort((a, b) => b.lab.updatedAt - a.lab.updatedAt);
  }, []);
  const items = useMemo(
    () =>
      (stored ?? []).map(({ lab, hand }): LabItem => {
        const summary = summarizeLab(lab.data);
        const title = lab.name || summary.title;
        const note = lab.data.notes.find((n) => n.trim()) ?? '';
        return { lab, hand, summary, title, note, search: [title, summary.title, ...summary.board, hand?.limit, hand?.table, ...lab.data.notes].join(' ').toLowerCase() };
      }),
    [stored],
  );
  const words = query.trim().toLowerCase().split(/\s+/);
  const shown = items.filter((item) => words.every((word) => item.search.includes(word)));

  const importText = async (text: string) => {
    const id = buildReplay(text)?.id;
    const { id: lab, partial } = await createLabFromText(text, id && (await db.hands.get(id)) ? id : null);
    if (partial) toast(`Import partiel : ${partial}`, 'error');
    router.push(`/lab/?id=${lab}`);
  };
  const duplicate = async ({ lab, title }: LabItem) => {
    await saveLab(crypto.randomUUID(), { name: `${title} (copie)`, data: lab.data, handId: lab.handId });
    toast('Lab dupliqué');
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Mes labs"
        subtitle={items.length ? `${items.length} lab${items.length > 1 ? 's' : ''}` : undefined}
        actions={
          <>
            <Link href="/lab/queue/" className={cn(buttonVariants({ variant: 'gray' }), 'md:hidden')} aria-label="Mains à lab">
              <ListTodo />
              {queue?.size || null}
            </Link>
            {/* The phone tab bar is full: the equity calculator is reached from here. */}
            <Link href="/ekouilab/" aria-label="Ekouilab" title="Calculateur d’équité" className={cn(buttonVariants({ variant: 'gray', size: 'icon' }), 'md:hidden')}>
              <Scale />
            </Link>
            <Button variant="gray" onClick={() => setImporting(true)} aria-label="Coller une main" title="Créer un lab depuis l’historique texte d’une main">
              <ClipboardPaste />
              <span className="max-md:hidden">Coller une main</span>
            </Button>
            <Button variant="prominent" onClick={newLab}>
              <Plus />
              Nouveau lab
            </Button>
          </>
        }
      />
      {stored && !items.length ? (
        <Card>
          <EmptyState
            icon={FlaskConical}
            title="Aucun lab"
            description="Construisez un spot de zéro, ou envoyez une main au Lab depuis l’historique ou le replayer."
          >
            <Button variant="prominent" onClick={newLab}>
              <Plus />
              Nouveau lab
            </Button>
            <Button variant="gray" onClick={() => router.push('/hands/')}>
              Choisir une main
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <>
          <SearchField value={query} onChange={setQuery} placeholder="Nom, main (AKs), position, note…" className="md:max-w-sm" />
          <Card className="overflow-hidden">
            {shown.length ? (
              <ul>
                {shown.map((item) => (
                  <LabRow
                    key={item.lab.id}
                    item={item}
                    onRename={() => setRenaming(item)}
                    onDuplicate={() => void duplicate(item)}
                    onDelete={() => setDeleting(item)}
                  />
                ))}
              </ul>
            ) : (
              stored && <EmptyState icon={SearchX} title="Aucun lab" description="Aucun lab ne correspond à cette recherche." />
            )}
          </Card>
        </>
      )}
      {importing && <ImportTextDialog onImport={importText} onClose={() => setImporting(false)} />}
      {renaming && (
        <RenameLabDialog
          name={renaming.lab.name}
          placeholder={renaming.summary.title}
          onSave={(name) => void saveLab(renaming.lab.id, { name })}
          onClose={() => setRenaming(null)}
        />
      )}
      {deleting && (
        <DeleteLabDialog title={deleting.title} onDelete={() => void deleteLab(deleting.lab.id).then(() => toast('Lab supprimé'))} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}

function LabRow({ item, onRename, onDuplicate, onDelete }: { item: LabItem; onRename: () => void; onDuplicate: () => void; onDelete: () => void }) {
  const { lab, hand, summary, title, note } = item;
  return (
    <li className="group/row flex items-center border-b pr-2 transition-colors last:border-0 hover:bg-fill-quaternary">
      <Link
        href={`/lab/?id=${lab.id}`}
        className="grid min-w-0 flex-1 grid-cols-[60px_minmax(0,1fr)] items-center gap-x-4 gap-y-1 px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 md:grid-cols-[60px_minmax(0,1.2fr)_150px_minmax(0,1fr)_120px]"
      >
        <span className="flex gap-0.5">
          {summary.hero.length ? summary.hero.map((card) => <MiniCard key={card} card={card} />) : <span className="text-tertiary">—</span>}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-callout font-medium">{title}</span>
          <span className="block truncate text-caption text-muted-foreground">
            {hand ? (
              <>
                {hand.limit} · {hand.table}
                <span className={cn('ml-1.5 font-medium tabular-nums', toneClass(hand.net))}>{signed(formatStake(hand.net, hand.gameType === 'cash'), hand.net)}</span>
              </>
            ) : (
              'Spot libre'
            )}
          </span>
        </span>
        <span className="flex gap-0.5 max-md:col-start-2">
          {summary.board.length ? summary.board.map((card) => <MiniCard key={card} card={card} />) : <span className="text-caption text-tertiary max-md:hidden">Préflop</span>}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground max-md:hidden">
          {note && (
            <>
              <NotebookPen className="size-3.5 shrink-0" />
              <span className="truncate">{note}</span>
            </>
          )}
        </span>
        <span className="text-right font-mono text-caption tabular-nums text-muted-foreground max-md:hidden" title="Dernière modification">
          {dateFormat.format(lab.updatedAt)}
        </span>
      </Link>
      <ActionMenu
        label={`Actions de ${title}`}
        className="border-transparent bg-transparent"
        actions={[
          { label: 'Renommer', icon: <Pencil />, onSelect: onRename },
          { label: 'Dupliquer', icon: <Copy />, onSelect: onDuplicate },
          { label: 'Supprimer', icon: <Trash2 />, onSelect: onDelete, destructive: true },
        ]}
      >
        <Ellipsis />
      </ActionMenu>
    </li>
  );
}
