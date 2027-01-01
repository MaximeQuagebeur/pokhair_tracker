'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react';
import {
  Check,
  CircleHelp,
  Clipboard,
  Copy,
  Download,
  Eraser,
  Eye,
  FolderPlus,
  Grid3x3,
  Import,
  LoaderCircle,
  Paintbrush,
  Pencil,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react';
import { RangeGrid } from '@/components/ranges/range-grid';
import { RangeTree } from '@/components/ranges/range-tree';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { ActionMenu } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { toast } from '@/components/ui/toast';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, loadRangeWorkspace, saveRangeLibrary, saveRangeUi } from '@/lib/db';
import {
  allRangeEntries,
  categoryValues,
  cloneRange,
  countRanges,
  createRangeNode,
  dataOf,
  deleteRangeCategory,
  deleteRangeNode,
  findRangeNode,
  folderCount,
  hasRangeData,
  isFolderInside,
  moveRangeNode,
  newRangeId,
  paintRangeCells,
  parseRangeLibraryFile,
  parseRangeText,
  rangeCombos,
  rangeComposition,
  rangeLabel,
  rangePath,
  rangeToText,
  replaceCategoryFromText,
  tidyRangeData,
} from '@/lib/ranges/engine';
import {
  DEFAULT_RANGE_LIBRARY,
  DEFAULT_RANGE_UI,
  RANGE_COLORS,
  type BrushCategory,
  type BrushMode,
  type RangeData,
  type RangeLibrary,
  type RangeNode,
  type RangeUi,
} from '@/lib/ranges/types';
import { cn } from '@/lib/utils';

const QUICK_GROUPS: { label: string; match: (index: number) => boolean }[] = [
  { label: 'Paires', match: (i) => Math.floor(i / 13) === i % 13 },
  { label: 'Suited', match: (i) => Math.floor(i / 13) < i % 13 },
  { label: 'Offsuit', match: (i) => Math.floor(i / 13) > i % 13 },
  { label: 'Broadways', match: (i) => Math.floor(i / 13) <= 4 && i % 13 <= 4 && Math.floor(i / 13) !== i % 13 },
  { label: 'As suited', match: (i) => Math.floor(i / 13) === 0 && i % 13 > 0 },
  { label: 'Connecteurs suited', match: (i) => i % 13 === Math.floor(i / 13) + 1 },
  { label: 'Toute la grille', match: () => true },
];

interface HistoryStep {
  id: string;
  before: string | null;
  after: string | null;
}

type HistoryChange = HistoryStep[];
type ModalState =
  | { type: 'category'; id: string | null; name: string; color: string }
  | { type: 'copy'; targets: string[] }
  | { type: 'move'; id: string; folderId: string }
  | { type: 'delete'; id: string }
  | { type: 'import'; library: RangeLibrary; ui: RangeUi | null; file: string; savedAt?: number }
  | { type: 'help' }
  | null;

const snapData = (data: RangeData | undefined) => data && hasRangeData(data) ? JSON.stringify(data) : null;
const restoreData = (library: RangeLibrary, id: string, value: string | null) => {
  if (value === null) delete library.data[id];
  else library.data[id] = JSON.parse(value) as RangeData;
};

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('flex flex-col gap-3 p-4', className)}>
      <h2 className="label-caps">{title}</h2>
      {children}
    </Card>
  );
}

function CaretButton({ onClick, children, className }: { onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center rounded-md bg-fill-tertiary px-3 text-footnote font-medium text-foreground transition-colors hover:bg-fill-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
        className,
      )}
    >
      {children}
    </button>
  );
}

function validUi(library: RangeLibrary, saved: RangeUi | null): RangeUi {
  const selectedId = saved?.selectedId && findRangeNode(library.tree, saved.selectedId)?.node.t === 'r' ? saved.selectedId : null;
  const folderId = saved?.folderId && findRangeNode(library.tree, saved.folderId)?.node.t === 'd' ? saved.folderId : null;
  const rawBrush = saved?.brush && (saved.brush.mode === 'fill' || saved.brush.mode === 'frame') ? saved.brush : DEFAULT_RANGE_UI.brush;
  const cat = rawBrush.cat === '_gum' || library.cats.some((item) => item.id === rawBrush.cat) ? rawBrush.cat : library.cats[0]?.id ?? '_gum';
  const brush = { ...rawBrush, cat };
  return { selectedId, folderId, mode: saved?.mode === 'read' ? 'read' : 'edit', brush: { ...brush, frequency: Math.max(5, Math.min(100, Math.round(brush.frequency / 5) * 5)) } };
}

function usageOfCategory(library: RangeLibrary, id: string) {
  let count = 0;
  for (const data of Object.values(library.data)) {
    for (const fill of Object.values(data.f)) if (fill[id]) count++;
    for (const frame of Object.values(data.b)) if (frame === id) count++;
  }
  return count;
}

export function RangeWorkspace() {
  const [library, setLibrary] = useState<RangeLibrary>(() => cloneRange(DEFAULT_RANGE_LIBRARY));
  const [ui, setUi] = useState<RangeUi>(() => cloneRange(DEFAULT_RANGE_UI));
  const { mode } = ui;
  const [loaded, setLoaded] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [modal, setModal] = useState<ModalState>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [undo, setUndo] = useState<HistoryChange[]>([]);
  const [redo, setRedo] = useState<HistoryChange[]>([]);
  const [clip, setClip] = useState<RangeData | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [textCategory, setTextCategory] = useState('raise');
  const [textDraft, setTextDraft] = useState('');
  const [textError, setTextError] = useState('');
  const [gridHeight, setGridHeight] = useState(0);
  const [gridSize, setGridSize] = useState(0);
  const rangeGridPanel = useRef<HTMLDivElement>(null);
  const rangeCard = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const libraryRef = useRef(library);
  const uiRef = useRef(ui);
  const applyingStoredLibrary = useRef(false);
  const localLibraryChanged = useRef(false);
  const lastLibraryStamp = useRef(0);
  const storedLibraryRecord = useLiveQuery(() => db.rangeLibraries.get('main'), []);
  const stroke = useRef<{ id: string; before: string | null } | null>(null);
  const libraryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const uiTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commitLibrary = useCallback((next: RangeLibrary) => {
    libraryRef.current = next;
    setLibrary(next);
    if (!applyingStoredLibrary.current) localLibraryChanged.current = true;
  }, []);
  const commitUi = useCallback((next: RangeUi) => {
    uiRef.current = next;
    setUi(next);
  }, []);

  useEffect(() => {
    let alive = true;
    loadRangeWorkspace()
      .then(({ library: storedLibrary, ui: storedUi }) => {
        if (!alive) return;
        const nextLibrary = storedLibrary?.library ?? cloneRange(DEFAULT_RANGE_LIBRARY);
        const nextUi = validUi(nextLibrary, storedUi?.value ?? null);
        applyingStoredLibrary.current = true;
        commitLibrary(nextLibrary);
        applyingStoredLibrary.current = false;
        localLibraryChanged.current = false;
        lastLibraryStamp.current = storedLibrary?.updatedAt ?? 0;
        commitUi(nextUi);
        setStorageReady(true);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        console.error('Failed to load ranges', error);
        setSaveState('error');
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [commitLibrary, commitUi]);

  useEffect(() => {
    if (!loaded || !storageReady || !storedLibraryRecord) return;
    if (storedLibraryRecord.updatedAt <= lastLibraryStamp.current) return;
    lastLibraryStamp.current = storedLibraryRecord.updatedAt;
    // A local edit still waiting for its debounce is authoritative on this device.
    if (localLibraryChanged.current) return;
    if (JSON.stringify(storedLibraryRecord.library) === JSON.stringify(libraryRef.current)) return;
    applyingStoredLibrary.current = true;
    commitLibrary(storedLibraryRecord.library);
    applyingStoredLibrary.current = false;
    commitUi(validUi(storedLibraryRecord.library, uiRef.current));
    setUndo([]);
    setRedo([]);
  }, [commitLibrary, commitUi, loaded, storageReady, storedLibraryRecord]);

  useEffect(() => {
    if (!loaded || !storageReady || !localLibraryChanged.current) return;
    clearTimeout(libraryTimer.current);
    setSaveState('saving');
    libraryTimer.current = setTimeout(() => {
      saveRangeLibrary({ id: 'main', library, updatedAt: Date.now() })
        .then(() => {
          localLibraryChanged.current = false;
          setSaveState('saved');
        })
        .catch((error: unknown) => {
          console.error('Failed to save ranges', error);
          setSaveState('error');
        });
    }, 250);
  }, [library, loaded, storageReady]);

  useEffect(() => {
    if (!loaded || !storageReady) return;
    clearTimeout(uiTimer.current);
    uiTimer.current = setTimeout(() => {
      saveRangeUi({ id: 'main', value: ui, updatedAt: Date.now() }).catch((error: unknown) => {
        console.error('Failed to save ranges UI', error);
        setSaveState('error');
      });
    }, 250);
  }, [ui, loaded, storageReady]);

  useEffect(() => {
    const flush = () => {
      if (!loaded || !storageReady) return;
      if (localLibraryChanged.current) void saveRangeLibrary({ id: 'main', library: libraryRef.current, updatedAt: Date.now() });
      void saveRangeUi({ id: 'main', value: uiRef.current, updatedAt: Date.now() });
    };
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
    };
  }, [loaded, storageReady]);

  const selected = ui.selectedId ? findRangeNode(library.tree, ui.selectedId) : null;
  const selectedData = ui.selectedId ? library.data[ui.selectedId] ?? null : null;


  useEffect(() => {
    const element = rangeGridPanel.current;
    if (!element) {
      setGridHeight(0);
      setGridSize(0);
      return;
    }
    const update = () => {
      const rect = element.getBoundingClientRect();
      const desktop = window.matchMedia('(min-width: 768px)').matches;
      if (!desktop) {
        setGridHeight(0);
        setGridSize(0);
        return;
      }
      // The folder tree may grow down to the bottom of the whole range card, not just the grid.
      setGridHeight(Math.ceil(rangeCard.current?.getBoundingClientRect().height ?? rect.height));
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const overhead = desktop ? (mode === 'edit' ? 210 : 175) : (mode === 'edit' ? 260 : 220);
      const bottomRoom = desktop ? 24 : 88;
      const availableHeight = viewportHeight - rect.top - overhead - bottomRoom;
      const width = Math.max(1, Math.floor(element.clientWidth));
      setGridSize(Math.max(1, Math.floor(Math.min(width, availableHeight))));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (rangeCard.current) observer.observe(rangeCard.current);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, [loaded, ui.selectedId, mode]);

  const category = library.cats.find((item) => item.id === ui.brush.cat);
  const counts = useMemo(() => countRanges(library.tree), [library.tree]);
  const composition = useMemo(() => rangeComposition(selectedData), [selectedData]);
  const selectedTextCategory = library.cats.some((item) => item.id === textCategory) ? textCategory : library.cats[0]?.id ?? '';

  useEffect(() => {
    if (!selectedTextCategory) return;
    const values = categoryValues(selectedData, selectedTextCategory);
    setTextDraft(rangeToText(values));
    setTextError('');
  }, [selectedData, selectedTextCategory]);

  const setBrush = (patch: Partial<RangeUi['brush']>) =>
    commitUi({ ...uiRef.current, brush: { ...uiRef.current.brush, ...patch } });

  const commitDataEdit = (ids: string[], edit: (next: RangeLibrary) => void, message?: string) => {
    const next = cloneRange(libraryRef.current);
    const before = ids.map((id) => ({ id, value: snapData(next.data[id]) }));
    edit(next);
    const change: HistoryChange = before.flatMap(({ id, value }) => {
      const after = snapData(next.data[id]);
      return value !== after ? [{ id, before: value, after }] : [];
    });
    if (!change.length) return false;
    commitLibrary(next);
    setUndo((history) => [...history.slice(-299), change]);
    setRedo([]);
    if (message) toast(message);
    return true;
  };

  const applyHistory = (from: HistoryChange[], to: HistoryChange[], direction: 'before' | 'after') => {
    const change = from[from.length - 1];
    if (!change) return;
    const next = cloneRange(libraryRef.current);
    for (const item of change) restoreData(next, item.id, direction === 'before' ? item.before : item.after);
    commitLibrary(next);
    if (direction === 'before') {
      setUndo((items) => items.slice(0, -1));
      setRedo((items) => [...items, change]);
    } else {
      setRedo((items) => items.slice(0, -1));
      setUndo((items) => [...items, change]);
    }
  };

  const paint = (cells: number[], erase: boolean) => {
    const id = uiRef.current.selectedId;
    if (!id) return;
    commitDataEdit([id], (next) => {
      const data = dataOf(next, id)!;
      paintRangeCells(data, cells, uiRef.current.brush, erase);
      tidyRangeData(next, id);
    });
  };

  const strokeStart = () => {
    const id = uiRef.current.selectedId;
    if (!id) return;
    stroke.current = { id, before: snapData(libraryRef.current.data[id]) };
  };
  const strokeCell = (index: number, erase: boolean) => {
    const current = stroke.current;
    if (!current) return;
    const next = cloneRange(libraryRef.current);
    const data = dataOf(next, current.id)!;
    paintRangeCells(data, [index], uiRef.current.brush, erase);
    commitLibrary(next);
  };
  const strokeEnd = () => {
    const current = stroke.current;
    stroke.current = null;
    if (!current) return;
    const next = cloneRange(libraryRef.current);
    tidyRangeData(next, current.id);
    const after = snapData(next.data[current.id]);
    if (after !== current.before) {
      commitLibrary(next);
      const change = [{ id: current.id, before: current.before, after }];
      setUndo((history) => [...history.slice(-299), change]);
      setRedo([]);
    }
  };

  const mutateTree = (edit: (next: RangeLibrary) => void) => {
    const next = cloneRange(libraryRef.current);
    edit(next);
    commitLibrary(next);
    return next;
  };

  const selectRange = (id: string) => {
    const found = findRangeNode(libraryRef.current.tree, id);
    if (!found || found.node.t !== 'r') return;
    commitUi({ ...uiRef.current, selectedId: id, folderId: found.parent?.id ?? null });
    anchor.current = null;
    setHovered(null);
  };

  const setFolder = (id: string) => commitUi({ ...uiRef.current, folderId: id });
  const toggleFolder = (id: string) =>
    mutateTree((next) => {
      const found = findRangeNode(next.tree, id);
      if (found?.node.t === 'd') found.node.open = !found.node.open;
    });

  const create = (type: 'd' | 'r', folderId?: string) => {
    const id = newRangeId();
    const node = createRangeNode(type, type === 'd' ? 'Nouveau dossier' : 'Nouvelle range', id);
    mutateTree((next) => {
      const folder = folderId ? findRangeNode(next.tree, folderId) : null;
      const list = folder?.node.t === 'd' ? folder.node.kids : next.tree;
      list.push(node);
      if (folder?.node.t === 'd') folder.node.open = true;
    });
    if (type === 'r') {
      commitUi({ ...uiRef.current, selectedId: id, folderId: folderId ?? null });
      setEditingId(id);
      setEditingDraft(node.name);
    } else {
      commitUi({ ...uiRef.current, folderId: id });
      setEditingId(id);
      setEditingDraft(node.name);
    }
  };

  const duplicate = (id: string) => {
    const next = cloneRange(libraryRef.current);
    const found = findRangeNode(next.tree, id);
    if (!found || found.node.t !== 'r') return;
    const copyId = newRangeId();
    const copy = { id: copyId, t: 'r' as const, name: `${found.node.name} (copie)`, ...(found.node.color ? { color: found.node.color } : {}) };
    found.list.splice(found.list.indexOf(found.node) + 1, 0, copy);
    if (next.data[id]) next.data[copyId] = cloneRange(next.data[id]);
    commitLibrary(next);
    commitUi({ ...uiRef.current, selectedId: copyId });
  };

  const startRename = (id: string) => {
    const node = findRangeNode(libraryRef.current.tree, id)?.node;
    if (!node) return;
    setEditingId(id);
    setEditingDraft(node.name);
  };

  const commitRename = () => {
    if (!editingId) return;
    const id = editingId;
    const name = editingDraft.trim().slice(0, 80);
    if (name) {
      mutateTree((next) => {
        const found = findRangeNode(next.tree, id);
        if (found && found.node.name !== name) found.node.name = name;
      });
    }
    setEditingId(null);
    setEditingDraft('');
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingDraft('');
  };

  const setNodeColor = (id: string, color: string) => {
    mutateTree((next) => {
      const found = findRangeNode(next.tree, id);
      if (!found) return;
      if (color) found.node.color = color;
      else delete found.node.color;
    });
  };

  const dropNode = (id: string, folderId: string | null, beforeId?: string) => {
    const next = cloneRange(libraryRef.current);
    if (moveRangeNode(next.tree, id, folderId, beforeId)) commitLibrary(next);
  };

  const clearRange = () => {
    if (!uiRef.current.selectedId) return;
    const id = uiRef.current.selectedId;
    commitDataEdit([id], (next) => delete next.data[id], 'Range vidée. Annulez pour revenir.');
  };

  const copyRange = () => {
    const data = uiRef.current.selectedId ? libraryRef.current.data[uiRef.current.selectedId] : null;
    if (!hasRangeData(data)) return toast('La range affichée est vide.', 'error');
    setClip(cloneRange(data));
    toast('Range copiée. Ouvrez une autre range puis collez-la.');
  };
  const pasteRange = () => {
    const id = uiRef.current.selectedId;
    if (!id || !clip) return;
    const copied = cloneRange(clip);
    commitDataEdit([id], (next) => {
      next.data[id] = copied;
    }, 'Range collée.');
  };

  const applyQuickGroup = (match: (index: number) => boolean) => {
    const cells = Array.from({ length: 169 }, (_, index) => index).filter(match);
    paint(cells, false);
  };

  const exportLibrary = (format: 'json' | 'html') => {
    const now = Date.now();
    const payload = { v: 1, savedAt: now, library, ui };
    const json = JSON.stringify(payload, null, 2);
    const safeJson = json.replace(/</g, '\u003c');
    const contents = format === 'json'
      ? json
      : `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sauvegarde Pok'Hair Ranges</title></head><body><main><h1>Sauvegarde Pok'Hair Ranges</h1><p>Ouvrez Pok'Hair Tracker, allez dans Ranges puis choisissez Importer pour restaurer cette bibliothèque.</p></main><script id="lib-data" type="application/json">${safeJson}</script></body></html>`;
    const mime = format === 'json' ? 'application/json' : 'text/html';
    const file = `pokhair-ranges-${new Date(now).toISOString().slice(0, 10)}.${format}`;
    const href = URL.createObjectURL(new Blob([contents], { type: mime }));
    const link = document.createElement('a');
    link.href = href;
    link.download = file;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    toast(`Bibliothèque « ${file} » exportée`);
  };


  const importFile = async (file: File) => {
    try {
      const imported = parseRangeLibraryFile(await file.text());
      if (!imported || !allRangeEntries(imported.library.tree).length) {
        toast(`${file.name} : aucune range trouvée.`, 'error');
        return;
      }
      let importedUi: RangeUi | null = null;
      try {
        const raw = JSON.parse(await file.text()) as { ui?: RangeUi };
        importedUi = raw.ui ? validUi(imported.library, raw.ui) : null;
      } catch {
        // HTML / legacy formats do not have a UI object.
      }
      setModal({ type: 'import', library: imported.library, ui: importedUi, file: file.name, savedAt: imported.savedAt });
    } catch (error) {
      console.error('Range import failed', error);
      toast(`${file.name} : fichier invalide.`, 'error');
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target instanceof HTMLElement && event.target.closest('[data-dialog]'))) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      if (mode === 'read') return;
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if (mod && key === 'z') {
        event.preventDefault();
        event.shiftKey ? applyHistory(redo, undo, 'after') : applyHistory(undo, redo, 'before');
      } else if (mod && key === 'y') {
        event.preventDefault();
        applyHistory(redo, undo, 'after');
      } else if (mod && key === 'c') {
        event.preventDefault();
        copyRange();
      } else if (mod && key === 'v') {
        event.preventDefault();
        pasteRange();
      } else if (!mod && !event.altKey) {
        const shortcuts: Record<string, string> = { r: 'raise', c: 'call', f: 'fold' };
        if (shortcuts[key] && libraryRef.current.cats.some((item) => item.id === shortcuts[key])) setBrush({ cat: shortcuts[key] });
        else if (key === 'e') setBrush({ cat: '_gum' });
        else if (key === 'm') setBrush({ mode: uiRef.current.brush.mode === 'fill' ? 'frame' : 'fill' });
        else if (/^[0-9]$/.test(key)) setBrush({ frequency: key === '0' ? 100 : Number(key) * 10 });
        else return;
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const renderModal = () => {
    if (!modal) return null;
    if (modal.type === 'category') {
      const editing = modal.id;
      const usage = editing ? usageOfCategory(library, editing) : 0;
      const save = () => {
        const name = modal.name.trim().slice(0, 40);
        if (!name) return;
        const next = cloneRange(libraryRef.current);
        if (editing) {
          const item = next.cats.find((category) => category.id === editing);
          if (item) {
            item.name = name;
            item.color = modal.color;
          }
        } else {
          const id = newRangeId();
          next.cats.push({ id, name, color: modal.color });
          setBrush({ cat: id });
        }
        commitLibrary(next);
        setModal(null);
      };
      return (
        <Dialog title={editing ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setModal(null)}>
          <div className="flex flex-col gap-5">
            <label className="flex flex-col gap-1.5">
              <span className="text-footnote font-semibold text-muted-foreground">Libellé</span>
              <input
                autoFocus
                value={modal.name}
                onChange={(event) => setModal({ ...modal, name: event.target.value })}
                placeholder="Ex. 3bet bluff, Value, Limp…"
                maxLength={40}
                className="h-11 rounded-xl bg-fill-quaternary px-3.5 text-body focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
              />
            </label>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-footnote font-semibold text-muted-foreground">Couleur</legend>
              <div className="flex flex-wrap gap-2">
                {RANGE_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={color}
                    aria-pressed={modal.color === color}
                    onClick={() => setModal({ ...modal, color })}
                    className={cn('flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-elevated', modal.color === color && 'ring-2 ring-foreground')}
                    style={{ backgroundColor: color, color: '#fff' }}
                  >
                    {modal.color === color && <Check className="size-4" strokeWidth={3} />}
                  </button>
                ))}
                <input
                  type="color"
                  value={modal.color}
                  aria-label="Autre couleur"
                  onChange={(event) => setModal({ ...modal, color: event.target.value })}
                  className="size-8 rounded-lg border-0 bg-transparent"
                />
              </div>
            </fieldset>
            <div className="flex justify-between gap-2">
              <div>
                {editing && (
                  <Button
                    variant="destructive-tinted"
                    disabled={library.cats.length <= 1}
                    onClick={() => {
                      if (usage && !window.confirm(`La catégorie est utilisée dans ${usage} case(s). Continuer ?`)) return;
                      const next = cloneRange(libraryRef.current);
                      const cat = deleteRangeCategory(next, editing);
                      commitLibrary(next);
                      commitUi({ ...uiRef.current, brush: { ...uiRef.current.brush, cat: cat as BrushCategory } });
                      setUndo([]);
                      setRedo([]);
                      setModal(null);
                    }}
                  >
                    Supprimer{usage ? ` (${usage})` : ''}
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="gray" onClick={() => setModal(null)}>Annuler</Button>
                <Button variant="prominent" disabled={!modal.name.trim()} onClick={save}>Enregistrer</Button>
              </div>
            </div>
          </div>
        </Dialog>
      );
    }
    if (modal.type === 'copy') {
      const entries = allRangeEntries(library.tree).filter((entry) => entry.id !== ui.selectedId);
      return (
        <Dialog title="Copier vers…" onClose={() => setModal(null)} size="lg">
          <p className="mb-3 text-subheadline text-muted-foreground">Les remplissages et cadres seront remplacés. Cette action peut être annulée.</p>
          <div className="max-h-[48dvh] overflow-y-auto rounded-xl bg-fill-quaternary">
            {entries.map((entry) => {
              const checked = modal.targets.includes(entry.id);
              return (
                <label key={entry.id} className="flex min-h-11 items-center gap-3 border-b px-4 last:border-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => setModal({ ...modal, targets: checked ? modal.targets.filter((id) => id !== entry.id) : [...modal.targets, entry.id] })}
                    className="size-4 accent-primary"
                  />
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                  {hasRangeData(library.data[entry.id]) && <span className="text-caption text-muted-foreground">déjà remplie</span>}
                </label>
              );
            })}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="gray" onClick={() => setModal(null)}>Annuler</Button>
            <Button
              variant="prominent"
              disabled={!modal.targets.length || !selectedData}
              onClick={() => {
                const copied = cloneRange(selectedData!);
                commitDataEdit(modal.targets, (next) => modal.targets.forEach((id) => (next.data[id] = cloneRange(copied))), `Range copiée vers ${modal.targets.length} range(s).`);
                setModal(null);
              }}
            >
              Copier
            </Button>
          </div>
        </Dialog>
      );
    }
    if (modal.type === 'move') {
      const moving = findRangeNode(library.tree, modal.id)?.node;
      const folders = [{ id: '', name: 'Racine', depth: 0 }];
      const collect = (nodes: RangeNode[], depth = 1) => {
        for (const node of nodes) if (node.t === 'd') {
          if (!isFolderInside(library.tree, modal.id, node.id)) folders.push({ id: node.id, name: node.name, depth });
          collect(node.kids, depth + 1);
        }
      };
      collect(library.tree);
      return (
        <Dialog title={`Déplacer « ${moving?.name ?? ''} »`} onClose={() => setModal(null)}>
          <div className="overflow-hidden rounded-xl bg-fill-quaternary">
            {folders.map((folder) => (
              <label key={folder.id || 'root'} className="flex min-h-11 items-center gap-3 border-b px-4 last:border-0">
                <input
                  type="radio"
                  name="destination"
                  checked={modal.folderId === folder.id}
                  onChange={() => setModal({ ...modal, folderId: folder.id })}
                  className="accent-primary"
                />
                <span style={{ paddingLeft: folder.depth * 14 }} className="truncate">{folder.name}</span>
              </label>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="gray" onClick={() => setModal(null)}>Annuler</Button>
            <Button
              variant="prominent"
              onClick={() => {
                dropNode(modal.id, modal.folderId || null);
                setModal(null);
              }}
            >
              Déplacer
            </Button>
          </div>
        </Dialog>
      );
    }
    if (modal.type === 'delete') {
      const found = findRangeNode(library.tree, modal.id)?.node;
      const ranges = found?.t === 'd' ? folderCount(found) : 1;
      return (
        <Dialog title="Supprimer" onClose={() => setModal(null)}>
          <p className="text-subheadline">
            Supprimer « {found?.name} »{ranges > 1 ? ` et ses ${ranges} ranges` : ''} ? Cette action ne peut pas être annulée.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="gray" onClick={() => setModal(null)}>Annuler</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const next = cloneRange(libraryRef.current);
                const removed = deleteRangeNode(next, modal.id);
                commitLibrary(next);
                setUndo((history) => history.filter((change) => !change.some((step) => removed.includes(step.id))));
                setRedo([]);
                if (removed.includes(uiRef.current.selectedId ?? '') || uiRef.current.folderId === modal.id) {
                  commitUi({ ...uiRef.current, selectedId: null, folderId: null });
                }
                setModal(null);
                toast(found?.t === 'r' ? 'Range supprimée.' : 'Dossier supprimé.');
              }}
            >
              Supprimer
            </Button>
          </div>
        </Dialog>
      );
    }
    if (modal.type === 'import') {
      const current = counts.ranges;
      const incoming = countRanges(modal.library.tree).ranges;
      return (
        <Dialog title="Restaurer les ranges" onClose={() => setModal(null)}>
          <p className="text-subheadline">
            Remplacer {current > 0 ? `les ${current} ranges actuelles` : 'la bibliothèque actuelle'} par les {incoming} ranges de « {modal.file} » ?
          </p>
          {modal.savedAt && Number.isFinite(modal.savedAt) && (
            <p className="mt-1 text-footnote text-muted-foreground">Sauvegarde du {new Date(modal.savedAt).toLocaleString('fr-FR')}.</p>
          )}
          <p className="mt-3 text-footnote text-muted-foreground">Pensez à exporter d’abord votre bibliothèque actuelle si vous voulez en garder une copie.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="gray" onClick={() => setModal(null)}>Annuler</Button>
            <Button
              variant="prominent"
              onClick={() => {
                commitLibrary(modal.library);
                commitUi({ ...validUi(modal.library, modal.ui), mode: uiRef.current.mode });
                setUndo([]);
                setRedo([]);
                setClip(null);
                setModal(null);
                toast(`${incoming} range(s) restaurée(s).`);
              }}
            >
              Restaurer
            </Button>
          </div>
        </Dialog>
      );
    }
    return (
      <Dialog title="Raccourcis" onClose={() => setModal(null)}>
        <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-subheadline">
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">M</kbd><span>Remplir / cadre</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">R C F</kbd><span>Raise / Call / Fold</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">E</kbd><span>Gomme</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">1…9 0</kbd><span>Fréquence 10…90 %, 100 %</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">Alt</kbd><span>Effacer</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">Maj + clic</kbd><span>Rectangle depuis la dernière case</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">⌘/Ctrl Z</kbd><span>Annuler</span>
          <kbd className="rounded bg-fill-tertiary px-2 py-0.5 font-mono text-footnote">⌘/Ctrl C/V</kbd><span>Copier / coller la range</span>
        </div>
      </Dialog>
    );
  };

  if (!loaded) {
    return (
      <Card className="flex items-center justify-center gap-2 py-24 text-subheadline text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
        Chargement des ranges…
      </Card>
    );
  }

  const selectedName = selected?.node.name;
  const hoverData = hovered === null ? null : selectedData?.f[hovered] ?? {};
  const hoverFrame = hovered === null ? null : selectedData?.b[hovered] ?? null;
  const isFrame = ui.brush.mode === 'frame';

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <PageHeader
        title="Ranges"
        subtitle={`${counts.ranges} range${counts.ranges > 1 ? 's' : ''} · ${counts.folders} dossier${counts.folders > 1 ? 's' : ''}`}
        actions={
          <>
            {mode === 'edit' && (
              <>
                <Button variant="gray" size="icon" onClick={() => applyHistory(undo, redo, 'before')} disabled={!undo.length} aria-label="Annuler" title="Annuler (⌘/Ctrl Z)">
                  <Undo2 />
                </Button>
                <Button variant="gray" size="icon" onClick={() => applyHistory(redo, undo, 'after')} disabled={!redo.length} aria-label="Rétablir" title="Rétablir (⌘/Ctrl Y)">
                  <Redo2 />
                </Button>
              </>
            )}
            <ActionMenu
              label="Exporter"
              actions={[
                { label: 'Exporter en JSON', icon: <Download />, onSelect: () => exportLibrary('json') },
                { label: 'Exporter en HTML', icon: <Download />, onSelect: () => exportLibrary('html') },
              ]}
              className="max-md:!size-10"
            >
              <Download />
            </ActionMenu>
            {mode === 'edit' && (
              <Button variant="gray" size="icon" onClick={() => importInput.current?.click()} aria-label="Importer" title="Restaurer une sauvegarde JSON ou RANGES.html">
                <Import />
              </Button>
            )}
            <Segmented
              aria-label="Mode ranges"
              size="sm"
              value={mode}
              options={[
                { value: 'read', label: <><Eye className="size-3.5" /> Lecture</> },
                { value: 'edit', label: <><Pencil className="size-3.5" /> Édition</> },
              ]}
              onChange={(next: RangeUi['mode']) => commitUi({ ...uiRef.current, mode: next })}
            />
          </>
        }
      />
      <input
        ref={importInput}
        type="file"
        hidden
        accept=".html,.htm,.json,text/html,application/json"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void importFile(file);
        }}
      />

      <div className={cn(
        'grid items-start gap-4',
        mode === 'read'
          ? 'md:grid-cols-[240px_minmax(0,1fr)] 2xl:grid-cols-[260px_minmax(0,1fr)]'
          : 'md:grid-cols-[240px_minmax(0,1fr)] 2xl:grid-cols-[260px_minmax(0,1fr)_320px]',
      )}>
        <Card
          className="min-h-[120px] overflow-hidden p-3 md:max-h-[var(--range-grid-height)] 2xl:sticky 2xl:top-5"
          style={gridHeight ? ({ '--range-grid-height': `${gridHeight}px` } as CSSProperties) : undefined}
        >
          <RangeTree
            nodes={library.tree}
            selectedId={ui.selectedId}
            folderId={ui.folderId}
            readOnly={mode === 'read'}
            onSelect={selectRange}
            onFolder={setFolder}
            onToggle={toggleFolder}
            onCreateFolder={() => create('d')}
            onCreateFolderIn={(id) => create('d', id)}
            onCreateRange={(id) => create('r', id)}
            editingId={editingId}
            editingDraft={editingDraft}
            onEditingDraft={setEditingDraft}
            onRenameStart={startRename}
            onRenameCommit={commitRename}
            onRenameCancel={cancelRename}
            onDuplicate={duplicate}
            onDelete={(id) => setModal({ type: 'delete', id })}
            onMove={(id) => setModal({ type: 'move', id, folderId: findRangeNode(library.tree, id)?.parent?.id ?? '' })}
            onColor={setNodeColor}
            onDrop={dropNode}
          />
        </Card>

        <div className="flex min-w-0 flex-col gap-3">
          {selected ? (
            <Card ref={rangeCard} className="flex flex-col gap-4 p-4 md:max-h-[calc(100dvh-9rem)] md:overflow-y-auto">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-caption font-semibold text-muted-foreground">{rangePath(library.tree, selected.node.id).join(' › ') || 'Racine'}</p>
                  {mode === 'read' ? (
                    <p className="max-w-full truncate text-title-2">{selectedName}</p>
                  ) : (
                    <button
                      type="button"
                      onDoubleClick={() => startRename(selected.node.id)}
                      onClick={() => startRename(selected.node.id)}
                      className="max-w-full truncate text-title-2 text-left hover:text-primary"
                      title="Renommer"
                    >
                      {selectedName}
                    </button>
                  )}
                </div>
                {mode === 'edit' && (
                  <div className="flex gap-2">
                    <Button variant="gray" size="sm" onClick={() => startRename(selected.node.id)}>Renommer</Button>
                    <Button variant="gray" size="sm" onClick={() => duplicate(selected.node.id)}>Dupliquer</Button>
                  </div>
                )}
              </div>
              <div ref={rangeGridPanel} className="flex justify-center">
                <RangeGrid
                  library={library}
                  data={selectedData}
                  readOnly={mode === 'read'}
                  size={gridSize}
                  anchor={anchor}
                  onPaint={paint}
                  onStrokeStart={strokeStart}
                  onStrokeCell={strokeCell}
                  onStrokeEnd={strokeEnd}
                  onHover={setHovered}
                />
              </div>
              <div className="flex min-h-5 flex-wrap justify-center gap-x-4 gap-y-1 text-footnote text-muted-foreground">
                {hovered !== null ? (
                  <>
                    <b className="text-foreground">{rangeLabel(hovered)}</b>
                    {library.cats.map((item) => hoverData?.[item.id] ? (
                      <span key={item.id} style={{ color: item.color }} className="font-semibold">
                        {item.name} {Math.round(hoverData[item.id] * 100)} %
                      </span>
                    ) : null)}
                    {!Object.keys(hoverData ?? {}).length && <span>vide</span>}
                    {hoverFrame && <span>cadre <b style={{ color: library.cats.find((item) => item.id === hoverFrame)?.color }}>{library.cats.find((item) => item.id === hoverFrame)?.name}</b></span>}
                    <span>{rangeCombos(hovered)} combos</span>
                  </>
                ) : (
                  <span>Survolez une case pour voir ses détails.</span>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-footnote text-muted-foreground">
                {library.cats.filter((item) => composition.byCategory[item.id] > 0 || composition.frames[item.id]).map((item) => (
                  <span key={item.id} className="inline-flex items-center gap-1.5">
                    <i
                      className="size-3 rounded-[3px]"
                      style={{
                        background: composition.byCategory[item.id] > 0 ? item.color : 'transparent',
                        boxShadow: composition.frames[item.id] ? `inset 0 0 0 2px ${item.color}` : undefined,
                      }}
                    />
                    {item.name}
                  </span>
                ))}
              </div>
              {mode === 'edit' && (
                <p className="text-center text-caption text-tertiary">
                  Glissez pour peindre · clic droit ou Alt pour effacer · Maj + clic pour un rectangle
                </p>
              )}
            </Card>
          ) : (
            <Card>
              <EmptyState icon={Grid3x3} title="Aucune range ouverte" description="Créez un dossier puis une range, ou ouvrez une range depuis l’arborescence.">
                <Button variant="gray" onClick={() => create('d', ui.folderId ?? undefined)}><FolderPlus />Nouveau dossier</Button>
                <Button variant="prominent" onClick={() => create('r', ui.folderId ?? undefined)}><Grid3x3 />Nouvelle range</Button>
              </EmptyState>
            </Card>
          )}
        </div>

        {mode === 'edit' && (
        <aside className="flex flex-col gap-3 md:col-span-2 md:max-h-[calc(100dvh-9rem)] md:overflow-y-auto 2xl:col-span-1">
          <Section title="Pinceau">
            <Segmented
              aria-label="Mode du pinceau"
              fill
              value={ui.brush.mode}
              options={[
                { value: 'fill', label: <><Paintbrush className="size-3.5" /> Remplir</> },
                { value: 'frame', label: <><span className="size-3.5 rounded-[3px] border-2 border-current" /> Cadre</> },
              ]}
              onChange={(mode: BrushMode) => setBrush({ mode })}
            />
            <div className="flex flex-wrap gap-1.5">
              {library.cats.map((item) => {
                const active = ui.brush.cat === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setBrush({ cat: item.id })}
                    onDoubleClick={() => setModal({ type: 'category', id: item.id, name: item.name, color: item.color })}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex h-8 items-center gap-1.5 rounded-md border-2 px-3 text-footnote font-semibold transition-colors',
                      active ? 'text-white' : 'bg-card text-foreground',
                    )}
                    style={{ borderColor: item.color, ...(active ? { backgroundColor: item.color } : {}) }}
                    title="Double-clic pour modifier la catégorie"
                  >
                    <span className={cn('size-2.5 rounded-[3px]', isFrame && 'border-2 border-current bg-transparent')} style={isFrame ? undefined : { backgroundColor: active ? '#fff' : item.color }} />
                    {item.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setBrush({ cat: '_gum' })}
                aria-pressed={ui.brush.cat === '_gum'}
                className={cn('inline-flex h-8 items-center gap-1.5 rounded-md border-2 border-dashed px-3 text-footnote font-semibold', ui.brush.cat === '_gum' ? 'border-foreground bg-foreground text-background' : 'border-muted-foreground text-muted-foreground')}
              >
                <Eraser className="size-3.5" /> Gomme
              </button>
              <button
                type="button"
                onClick={() => {
                  const color = RANGE_COLORS.find((item) => !library.cats.some((cat) => cat.color === item)) ?? RANGE_COLORS[3];
                  setModal({ type: 'category', id: null, name: '', color });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-dashed px-3 text-footnote font-medium text-muted-foreground hover:text-foreground"
              >
                <FolderPlus className="size-3.5" /> Catégorie
              </button>
            </div>
            {ui.brush.cat !== '_gum' && category && (
              <Button
                variant="plain"
                size="sm"
                className="-ml-2 self-start"
                onClick={() => setModal({ type: 'category', id: category.id, name: category.name, color: category.color })}
              >
                <Pencil />
                Modifier la catégorie
              </Button>
            )}
            {isFrame ? (
              <p className="rounded-xl bg-fill-quaternary p-3 text-footnote text-muted-foreground">Un cadre vaut toujours 100 %. Une case n’a qu’un seul cadre : le dernier peint remplace le précédent.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <label className="text-footnote font-semibold text-muted-foreground" htmlFor="range-frequency">Fréquence</label>
                <div className="flex items-center gap-3">
                  <input
                    id="range-frequency"
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={ui.brush.frequency}
                    onChange={(event) => setBrush({ frequency: Number(event.target.value) })}
                    className="min-w-0 flex-1 accent-primary"
                  />
                  <b className="w-12 text-right font-mono text-subheadline tabular-nums">{ui.brush.frequency} %</b>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[25, 33, 50, 67, 75, 100].map((frequency) => (
                    <CaretButton key={frequency} onClick={() => setBrush({ frequency })} className={ui.brush.frequency === frequency ? '!bg-primary !text-primary-foreground' : ''}>
                      {frequency} %
                    </CaretButton>
                  ))}
                </div>
              </div>
            )}
            <p className="text-footnote text-muted-foreground">
              {ui.brush.cat === '_gum'
                ? isFrame ? 'Chaque case peinte perd son cadre.' : 'Chaque case peinte perd son remplissage.'
                : category && (isFrame ? `Chaque case peinte reçoit un cadre ${category.name}.` : `Chaque case peinte passe à ${ui.brush.frequency} % de ${category.name} ; les autres catégories sont réduites si besoin.`)}
            </p>
            <div className="border-t pt-3">
              <p className="mb-2 text-caption font-semibold text-muted-foreground">Appliquer à</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_GROUPS.map((group) => (
                  <CaretButton key={group.label} onClick={() => applyQuickGroup(group.match)}>{group.label}</CaretButton>
                ))}
              </div>
            </div>
          </Section>

          <Section title="Composition">
            <div className="flex h-6 overflow-hidden rounded-lg bg-fill-tertiary">
              {library.cats.map((item) => {
                const value = (composition.byCategory[item.id] ?? 0) / composition.totalCombos;
                return value > 0.0005 ? (
                  <span key={item.id} className="flex min-w-0 items-center justify-center truncate text-[11px] font-bold text-white" style={{ flex: value, backgroundColor: item.color }}>
                    {value > 0.07 ? `${Math.round(value * 100)} %` : ''}
                  </span>
                ) : null;
              })}
            </div>
            <div className="grid grid-cols-[auto_1fr_auto] gap-x-3 gap-y-1 text-footnote">
              {library.cats.filter((item) => composition.byCategory[item.id]).map((item) => (
                <div key={item.id} className="contents">
                  <span className="font-semibold" style={{ color: item.color }}>{item.name}</span>
                  <span className="text-muted-foreground">{(Math.round(composition.byCategory[item.id] * 10) / 10).toLocaleString('fr-FR')} combos</span>
                  <span className="text-right font-mono tabular-nums">{(composition.byCategory[item.id] / composition.totalCombos * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %</span>
                </div>
              ))}
              {Object.entries(composition.byCategory).reduce((sum, [, value]) => sum + value, 0) < composition.totalCombos - 0.05 && (
                <div className="contents text-muted-foreground">
                  <span>Vide</span>
                  <span>{(Math.round((composition.totalCombos - Object.values(composition.byCategory).reduce((sum, value) => sum + value, 0)) * 10) / 10).toLocaleString('fr-FR')} combos</span>
                  <span className="text-right font-mono">{((1 - Object.values(composition.byCategory).reduce((sum, value) => sum + value, 0) / composition.totalCombos) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %</span>
                </div>
              )}
            </div>
            {Object.keys(composition.frames).length > 0 && (
              <div className="flex flex-col gap-1 border-t pt-2 text-footnote text-muted-foreground">
                <b className="text-caption">Cadres</b>
                {Object.entries(composition.frames).map(([id, frame]) => {
                  const item = library.cats.find((cat) => cat.id === id);
                  return <span key={id}><i className="mr-1.5 inline-block size-2.5 rounded-[2px] border-2 align-[-1px]" style={{ borderColor: item?.color }} />{item?.name ?? '?'} : {frame.cells} case{frame.cells > 1 ? 's' : ''} · {frame.combos} combos</span>;
                })}
              </div>
            )}
          </Section>

          <Section title="Outils">
            <div className="flex flex-wrap gap-2">
              <Button variant="gray" size="sm" disabled={!selected || !hasRangeData(selectedData)} onClick={() => setModal({ type: 'copy', targets: [] })}><Copy />Copier vers…</Button>
              <Button variant="gray" size="sm" disabled={!selected || !hasRangeData(selectedData)} onClick={copyRange}><Clipboard />Copier</Button>
              <Button variant="gray" size="sm" disabled={!clip || !selected} onClick={pasteRange}><Import />Coller</Button>
              <Button variant="destructive-tinted" size="sm" disabled={!selectedData || !hasRangeData(selectedData)} onClick={clearRange}><Trash2 />Vider</Button>
            </div>
          </Section>

          <Section title="Saisir en texte">
            <details>
              <summary className="cursor-pointer text-footnote font-semibold text-muted-foreground">Afficher le champ</summary>
              <div className="mt-3 flex flex-col gap-2.5">
                <p className="text-caption text-muted-foreground">Format : <code>QQ+, AKs, A5s-A2s, KQo:50</code>. « :50 » = 50 %. L’application remplace uniquement cette catégorie.</p>
                <select
                  value={selectedTextCategory}
                  onChange={(event) => setTextCategory(event.target.value)}
                  className="h-9 rounded-xl bg-fill-tertiary px-3 text-footnote focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
                  aria-label="Catégorie du texte"
                >
                  {library.cats.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <textarea
                  value={textDraft}
                  onChange={(event) => setTextDraft(event.target.value)}
                  rows={4}
                  spellCheck={false}
                  className="rounded-xl bg-fill-quaternary px-3 py-2 font-mono text-caption text-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
                  aria-label="Mains de la catégorie"
                />
                {textError && <p className="text-caption text-negative">{textError}</p>}
                <Button
                  variant="tinted"
                  disabled={!selected || !selectedTextCategory}
                  onClick={() => {
                    if (!ui.selectedId) return;
                    const parsed = parseRangeText(textDraft);
                    setTextError(parsed.invalid.length ? `Ignoré : ${parsed.invalid.join(', ')}.` : '');
                    const id = ui.selectedId;
                    const values = parsed.values;
                    commitDataEdit([id], (next) => {
                      const data = dataOf(next, id)!;
                      replaceCategoryFromText(data, selectedTextCategory, values);
                      tidyRangeData(next, id);
                    }, 'Texte appliqué.');
                  }}
                >
                  Appliquer le texte
                </Button>
              </div>
            </details>
          </Section>

          <button type="button" onClick={() => setModal({ type: 'help' })} className="mx-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-footnote text-muted-foreground hover:bg-fill-tertiary hover:text-foreground">
            <CircleHelp className="size-4" /> Aide et raccourcis
          </button>
        </aside>
        )}
      </div>

      <div className="flex items-center gap-2 text-caption text-muted-foreground">
        {saveState === 'saving' ? <LoaderCircle className="size-3.5 animate-spin" /> : saveState === 'saved' ? <Check className="size-3.5 text-positive" /> : <RotateCcw className="size-3.5 text-negative" />}
        {saveState === 'saving' ? 'Enregistrement…' : saveState === 'saved' ? 'Enregistré dans la base locale' : 'Erreur d’enregistrement'}
      </div>
      {renderModal()}
    </div>
  );
}
