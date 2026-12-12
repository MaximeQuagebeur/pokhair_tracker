'use client';

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ChevronDown, ChevronRight, Ellipsis, Folder, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { ActionMenu } from '@/components/ui/popover';
import { SearchField } from '@/components/ui/search-field';
import { folderCount } from '@/lib/ranges/engine';
import { NODE_COLORS, type RangeNode } from '@/lib/ranges/types';
import { cn } from '@/lib/utils';

interface RangeTreeProps {
  nodes: RangeNode[];
  selectedId: string | null;
  folderId: string | null;
  readOnly?: boolean;
  onSelect: (id: string) => void;
  onFolder: (id: string) => void;
  onToggle: (id: string) => void;
  onCreateFolder: () => void;
  onCreateFolderIn?: (folderId: string) => void;
  onCreateRange: (folderId?: string) => void;
  editingId: string | null;
  editingDraft: string;
  onEditingDraft: (value: string) => void;
  onRenameStart: (id: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string) => void;
  onColor: (id: string, color: string) => void;
  onDrop: (id: string, folderId: string | null, beforeId?: string) => void;
}

const matches = (node: RangeNode, query: string): boolean =>
  !query || node.name.toLocaleLowerCase('fr').includes(query) || (node.t === 'd' && node.kids.some((child) => matches(child, query)));

function RangeTreeNode({
  node,
  depth,
  query,
  inheritedColor,
  parentId,
  ...props
}: RangeTreeProps & { node: RangeNode; parentId: string | null; depth: number; query: string; inheritedColor?: string; draggingId: string | null; setDraggingId: (id: string | null) => void }) {
  const color = node.color ?? inheritedColor;
  const isFolder = node.t === 'd';
  const selected = node.id === props.selectedId;
  const current = isFolder && node.id === props.folderId;
  const open = isFolder && (node.open || !!query);
  const Icon = open ? FolderOpen : Folder;
  const [dropMode, setDropMode] = useState<'into' | 'before' | null>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const editing = props.editingId === node.id;
  useEffect(() => {
    if (!editing) return;
    renameInput.current?.focus();
    renameInput.current?.select();
  }, [editing]);

  const dragOver = (event: DragEvent) => {
    if (props.readOnly) return;
    if (!props.draggingId || props.draggingId === node.id) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const mode = isFolder && event.clientY > rect.top + rect.height * 0.3 ? 'into' : 'before';
    setDropMode(mode);
  };
  const clear = () => setDropMode(null);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    if (props.readOnly) return clear();
    if (!props.draggingId || props.draggingId === node.id) return clear();
    props.onDrop(props.draggingId, dropMode === 'into' ? node.id : parentId, dropMode === 'before' ? node.id : undefined);
    props.setDraggingId(null);
    clear();
  };

  const actions = [
    isFolder
      ? { label: 'Nouvelle range', icon: <Plus />, onSelect: () => props.onCreateRange(node.id) }
      : { label: 'Ouvrir', icon: <Icon />, onSelect: () => props.onSelect(node.id) },
    isFolder
      ? { label: 'Nouveau sous-dossier', icon: <Folder />, onSelect: () => props.onCreateFolderIn?.(node.id) }
      : { label: 'Dupliquer', icon: <Plus />, onSelect: () => props.onDuplicate(node.id) },
    { label: 'Renommer', icon: <Pencil />, onSelect: () => props.onRenameStart(node.id) },
    { label: 'Déplacer vers…', icon: <FolderOpen />, onSelect: () => props.onMove(node.id) },
    { label: 'Supprimer', icon: <Trash2 />, onSelect: () => props.onDelete(node.id), destructive: true },
  ];

  return (
    <>
      <div
        role="treeitem"
        aria-expanded={isFolder ? open : undefined}
        aria-selected={selected || undefined}
        draggable={!editing && !props.readOnly}
        onDragStart={(event) => {
          if (props.readOnly) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', node.id);
          props.setDraggingId(node.id);
        }}
        onDragEnd={() => props.setDraggingId(null)}
        onDragOver={dragOver}
        onDragLeave={clear}
        onDrop={drop}
        onClick={() => (isFolder ? props.onFolder(node.id) : props.onSelect(node.id))}
        className={cn(
          'group relative flex h-8 items-center gap-1.5 rounded-lg pr-1 transition-colors',
          selected ? 'ring-1 ring-inset' : current ? 'bg-fill-tertiary' : 'hover:bg-fill-quaternary',
          dropMode === 'into' && 'ring-2 ring-primary/50',
          dropMode === 'before' && 'before:absolute before:inset-x-1 before:top-0 before:h-0.5 before:rounded before:bg-primary',
        )}
        style={{
          paddingLeft: 4 + depth * 15,
          color: color ?? undefined,
          ...(selected && color
            ? { backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, boxShadow: `inset 0 0 0 1px ${color}80` }
            : selected
              ? { backgroundColor: 'rgb(var(--primary) / 0.15)' }
              : {}),
        }}
      >
        {isFolder ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              props.onToggle(node.id);
            }}
            aria-label={open ? `Fermer ${node.name}` : `Ouvrir ${node.name}`}
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground"
          >
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
        ) : (
          <span className="flex size-5 shrink-0 items-center justify-center">
            <span className="size-2.5 rounded-[3px] border-2 border-current" />
          </span>
        )}
        {isFolder && <Icon className="size-4 shrink-0" fill={open ? 'currentColor' : 'none'} fillOpacity={0.12} />}
        {editing ? (
          <input
            ref={renameInput}
            value={props.editingDraft}
            onChange={(event) => props.onEditingDraft(event.target.value)}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onDragStart={(event) => event.preventDefault()}
            draggable={false}
            onBlur={() => props.onRenameCommit()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                props.onRenameCommit();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                props.onRenameCancel();
              }
            }}
            aria-label={`Renommer ${node.name}`}
            maxLength={80}
            className="min-w-0 flex-1 rounded-md bg-card/90 px-1.5 py-0.5 text-footnote text-foreground outline-none ring-2 ring-primary/50"
          />
        ) : (
          <span
            className={cn('min-w-0 flex-1 truncate text-footnote', isFolder && 'font-semibold', !color && 'text-foreground')}
            onDoubleClick={(event) => {
              event.stopPropagation();
              if (!props.readOnly) props.onRenameStart(node.id);
            }}
          >
            {node.name}
          </span>
        )}
        {isFolder && <span className="text-caption-2 tabular-nums text-muted-foreground">{folderCount(node)}</span>}
        {!props.readOnly && (
          <ActionMenu
            label={`Actions de ${node.name}`}
            actions={actions}
            palette={{ colors: NODE_COLORS, value: node.color, onChange: (color) => props.onColor(node.id, color) }}
            className="!size-7 !bg-transparent text-muted-foreground opacity-0 hover:!bg-fill-tertiary group-hover:opacity-100 max-md:opacity-100"
          >
            <Ellipsis className="size-4" />
          </ActionMenu>
        )}
      </div>
      {isFolder && open && node.kids.filter((child) => matches(child, query)).map((child) => (
        <RangeTreeNode
          key={child.id}
          {...props}
          node={child}
          depth={depth + 1}
          query={query}
          inheritedColor={color}
          parentId={isFolder ? node.id : parentId}
        />
      ))}
    </>
  );
}

export function RangeTree(props: RangeTreeProps) {
  const [query, setQuery] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const normalized = query.trim().toLocaleLowerCase('fr');
  const filtered = useMemo(() => props.nodes.filter((node) => matches(node, normalized)), [props.nodes, normalized]);

  return (
    <div className="flex h-auto min-h-0 flex-col gap-3 md:max-h-[calc(var(--range-grid-height)-1.5rem)]">
      {!props.readOnly && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={props.onCreateFolder}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-fill-tertiary text-footnote font-medium hover:bg-fill-secondary"
          >
            <Folder className="size-3.5" /> Dossier
          </button>
          <button
            type="button"
            onClick={() => props.onCreateRange(props.folderId ?? undefined)}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-primary text-footnote font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="size-3.5" /> Range
          </button>
        </div>
      )}
      <SearchField value={query} onChange={setQuery} placeholder="Chercher une range" />
      <div
        role="tree"
        aria-label="Dossiers et ranges"
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1 scrollbar-none"
        onDragOver={(event) => draggingId && event.preventDefault()}
        onDrop={(event) => {
          if (!draggingId || (event.target as Element).closest('[role="treeitem"]')) return;
          props.onDrop(draggingId, null);
          setDraggingId(null);
        }}
      >
        {filtered.length ? filtered.map((node) => (
          <RangeTreeNode
            key={node.id}
            {...props}
            node={node}
            depth={0}
            parentId={null}
            query={normalized}
            draggingId={draggingId}
            setDraggingId={setDraggingId}
          />
        )) : (
          <p className="px-2 py-5 text-center text-footnote text-muted-foreground">
            {query ? 'Aucune range ne correspond.' : 'Aucun dossier. Créez un dossier puis une range.'}
          </p>
        )}
        {draggingId && (
          <div className="mt-2 rounded-lg border border-dashed border-primary/50 px-3 py-2 text-center text-caption text-primary">
            Déposer à la racine
          </div>
        )}
      </div>
    </div>
  );
}
