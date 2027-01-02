'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleCheck, Cloud, CloudOff, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import { RoomLogo } from '@/components/layout/room-logo';
import { SyncStatus } from '@/components/layout/sync-status';
import { ProfileRulesSection } from '@/components/players/profile-rules';
import { useSync } from '@/components/providers/sync-provider';
import { Button } from '@/components/ui/button';
import { List, ListRow, ListSection } from '@/components/ui/list';
import { PageHeader } from '@/components/ui/page-header';
import { Switch } from '@/components/ui/switch';
import { Segmented } from '@/components/ui/segmented';
import { getAccessKey, resetCloudCursors, setAccessKey } from '@/lib/cloud/client';
import { clearDatabase, db } from '@/lib/db';
import type { Room } from '@/lib/poker/types';
import { getThemePreference, setThemePreference, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

const THEME_OPTIONS = [
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
  { value: 'system', label: 'Auto' },
] as const;

/** Text field laid out as a row of an inset grouped list. */
const fieldClass =
  'h-11 w-full bg-transparent px-4 text-body text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:bg-fill-quaternary';

function ThemeSelector() {
  const [theme, setTheme] = useState<ThemePreference | null>(null);
  useEffect(() => setTheme(getThemePreference()), []);
  return (
    <Segmented<ThemePreference>
      aria-label="Thème"
      // No segment selected until the stored preference is read.
      value={theme ?? ('' as ThemePreference)}
      options={THEME_OPTIONS}
      onChange={(value) => {
        setThemePreference(value);
        setTheme(value);
      }}
    />
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p className="flex items-start gap-2 px-4 text-footnote text-negative">
      <TriangleAlert className="mt-px size-3.5 shrink-0" />
      {message}
    </p>
  );
}

/** Desktop: Turso credentials (stored encrypted by the Electron main process). */
function DesktopCloudSection() {
  const { cloud, cloudError, offline, status, progress, refreshCloud, pushAll } = useSync();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const busy = status === 'syncing' || saving;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!window.pokhair) return;
    setSaving(true);
    setFormError(null);
    try {
      await window.pokhair.configureCloud(url, token);
      setToken('');
      await refreshCloud();
      await pushAll();
    } catch (err) {
      setFormError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setSaving(false);
    }
  };

  const onDisconnect = async () => {
    if (!window.confirm('Déconnecter le cloud ? Les données déjà envoyées restent sur Turso.')) return;
    await window.pokhair?.disconnectCloud();
    await refreshCloud();
  };

  const error = formError ?? cloudError;
  // Connecting would send the hands: the form waits for the offline mode to be turned off.
  if (offline && !cloud?.configured) return null;
  return (
    <ListSection
      title={cloud?.configured ? 'Cloud (Turso)' : 'Cloud (Turso) · facultatif'}
      footer={
        cloud?.configured
          ? "Envoie chaque main analysée vers votre base Turso pour la consulter sur iPhone. Le jeton est chiffré localement et n'est jamais renvoyé à l'interface."
          : 'L’application fonctionne entièrement sans base : vos données restent sur cet appareil. Connectez-en une seulement pour retrouver vos mains sur iPhone.'
      }
    >
      {cloud?.configured ? (
        <List>
          <ListRow
            leading={offline ? <CloudOff className="size-5 text-muted-foreground" /> : <CircleCheck className="size-5 text-positive" />}
            title={offline ? 'En pause' : 'Connecté'}
            subtitle={<span className="font-mono">{cloud.url}</span>}
          />
          <ListRow
            onClick={pushAll}
            disabled={busy || offline}
            title={<span className="text-primary">{busy && progress.total ? `Envoi… ${progress.done} / ${progress.total}` : 'Tout renvoyer'}</span>}
            trailing={busy && <LoaderCircle className="size-4 animate-spin" />}
          />
          <ListRow onClick={onDisconnect} disabled={busy} title={<span className="text-negative">Déconnecter</span>} />
        </List>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <List>
            <li className="border-b">
              <input
                className={fieldClass}
                placeholder="libsql://poker-tracker-<pseudo>.turso.io"
                aria-label="URL de la base Turso"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
            </li>
            <li>
              <input
                className={fieldClass}
                type="password"
                placeholder="Auth Token"
                aria-label="Jeton d'authentification"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
            </li>
          </List>
          <Button type="submit" variant="prominent" className="self-start max-md:w-full" disabled={busy}>
            {saving ? <LoaderCircle className="animate-spin" /> : <Cloud />}
            Connecter et envoyer mes mains
          </Button>
        </form>
      )}
      {error && <ErrorNote message={error} />}
    </ListSection>
  );
}

/** PWA: access key protecting /api/cloud (APP_ACCESS_KEY on Vercel). */
function WebCloudSection() {
  const { status, pullCloud } = useSync();
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  useEffect(() => setHasKey(!!getAccessKey()), []);
  const syncing = status === 'syncing';

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAccessKey(key);
    setKey('');
    setHasKey(true);
    await pullCloud();
  };

  return (
    <ListSection
      title="Synchronisation cloud"
      footer="Les mains envoyées par l'application PC sont téléchargées sur cet appareil."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <List>
          <li>
            <input
              className={fieldClass}
              type="password"
              placeholder={hasKey ? 'Clé enregistrée — saisir pour la remplacer' : 'Clé d’accès (APP_ACCESS_KEY)'}
              aria-label="Clé d'accès"
              autoComplete="current-password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              required
            />
          </li>
        </List>
        <Button type="submit" variant="prominent" size="lg" disabled={!key}>
          Enregistrer la clé
        </Button>
      </form>
      <List className="mt-2">
        <ListRow
          onClick={pullCloud}
          disabled={!hasKey || syncing}
          title={<span className="text-primary">Synchroniser maintenant</span>}
          trailing={<RefreshCw className={cn('size-4 text-primary', syncing && 'animate-spin')} />}
        />
        <ListRow title={<SyncStatus className="text-subheadline" />} />
      </List>
    </ListSection>
  );
}

const FOLDER_HINTS: Record<Room, string> = {
  winamax: 'Dossier « history » de Winamax',
  betclic: 'Dossier des historiques de mains (.txt)',
};

export default function SettingsPage() {
  const { cloud, folders, isDesktop, isCloudWeb, offline, setOffline, status, chooseFolder, resync } = useSync();
  const hasFolder = !!(folders.winamax || folders.betclic);
  const handCount = useLiveQuery(() => db.hands.count(), []);
  const tournamentCount = useLiveQuery(() => db.tournaments.count(), []);
  const fileCount = useLiveQuery(() => db.files.count(), []);
  const busy = status === 'syncing';
  const count = (n: number | undefined) => (n ?? 0).toLocaleString('fr-FR');

  const onClear = async () => {
    if (!window.confirm('Supprimer toutes les mains importées ? Les fichiers source ne sont pas modifiés.')) return;
    await clearDatabase();
    resetCloudCursors();
  };

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <PageHeader title="Réglages" />
      <div className="flex w-full max-w-2xl flex-col gap-7 max-md:gap-6">
        <ListSection title="Apparence">
          <List>
            <ListRow title="Thème" trailing={<ThemeSelector />} />
          </List>
        </ListSection>

        {/* The web version reads the cloud, unless it is used on its own. */}
        {(!isCloudWeb || offline) && (
          <ListSection
            title="Dossiers d'historique"
            footer={
              <>
                Un dossier par room, surveillé en temps réel. Winamax : macOS{' '}
                <span className="font-mono">~/Library/Application Support/winamax/documents/accounts/&lt;pseudo&gt;/history</span>,
                Windows <span className="font-mono">%APPDATA%\winamax\documents\accounts\&lt;pseudo&gt;\history</span>.
              </>
            }
          >
            <List>
              {(['winamax', 'betclic'] as const).map((room) => (
                <ListRow
                  key={room}
                  leading={<RoomLogo room={room} className="size-7" />}
                  title={room === 'winamax' ? 'Winamax' : 'Betclic'}
                  subtitle={
                    <span className={cn(folders[room] && 'font-mono')} title={folders[room] ?? undefined}>
                      {folders[room] ?? FOLDER_HINTS[room]}
                    </span>
                  }
                  trailing={
                    <Button variant="gray" size="sm" onClick={() => chooseFolder(room)} disabled={busy}>
                      {folders[room] ? 'Modifier…' : 'Choisir…'}
                    </Button>
                  }
                />
              ))}
              <ListRow
                title={<SyncStatus className="text-subheadline" />}
                trailing={
                  isDesktop &&
                  hasFolder && (
                    <Button variant="ghost" size="icon-sm" onClick={() => resync()} disabled={busy} aria-label="Resynchroniser" title="Resynchroniser">
                      <RefreshCw className={cn(busy && 'animate-spin')} />
                    </Button>
                  )
                }
              />
            </List>
          </ListSection>
        )}

        <ListSection
          title="Confidentialité"
          footer={
            offline
              ? 'Rien ne quitte cet appareil : ni mains, ni notes, ni tags, ni ranges, ni labs. Ce qui change entre-temps sera envoyé si vous désactivez ce mode.'
              : isCloudWeb
                ? 'Activé, l’application fonctionne sans base : vous importez vos historiques depuis cet appareil, et les données déjà téléchargées restent disponibles.'
                : !cloud?.configured
                  ? 'Aucune base n’est connectée : vos données sont déjà uniquement sur cet appareil. Activé, ce mode masque aussi la connexion au cloud.'
                  : 'Activé, toute l’application fonctionne en local : vos mains sont lues depuis vos dossiers et rien n’est envoyé à la base Turso. Ce qui y est déjà y reste.'
          }
        >
          <List>
            <ListRow
              leading={<CloudOff className="size-5 text-muted-foreground" />}
              title="Mode hors ligne"
              trailing={<Switch aria-label="Mode hors ligne" checked={offline} onChange={setOffline} />}
            />
          </List>
        </ListSection>
        {isDesktop && <DesktopCloudSection />}
        {isCloudWeb && !offline && <WebCloudSection />}

        <ProfileRulesSection />

        <ListSection title="Données" footer="Les fichiers source ne sont jamais modifiés.">
          <List>
            <ListRow title="Mains" trailing={<span className="tabular-nums">{count(handCount)}</span>} />
            <ListRow title="Tournois" trailing={<span className="tabular-nums">{count(tournamentCount)}</span>} />
            <ListRow title="Fichiers analysés" trailing={<span className="tabular-nums">{count(fileCount)}</span>} />
          </List>
          <List className="mt-4">
            {isDesktop && (
              <ListRow
                onClick={() => resync(true)}
                disabled={busy || !hasFolder}
                title={<span className="text-primary">Réanalyser tous les fichiers</span>}
              />
            )}
            <ListRow onClick={onClear} disabled={busy} title={<span className="text-negative">Vider la base</span>} />
          </List>
        </ListSection>
      </div>
    </div>
  );
}
