import {
  ANNOTATION_KINDS,
  ANNOTATION_SANITIZERS,
  type AnnotationKind,
  type AnnotationRecord,
} from '@/lib/annotations';
import { readChanges, readHandText, readHandTexts, writeAnnotations, type CloudKind } from '@/lib/cloud/db';

// Only compiled for the Vercel build (`.web.ts` page extension, see next.config.mjs).
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 1000;
const MAX_TEXT_IDS = 200;
const MAX_ANNOTATIONS = 500;
const HAND_ID_RE = /^[\w-]+$/;
const FEED_KINDS: CloudKind[] = ['hands', 'tournaments', ...ANNOTATION_KINDS];
const isAnnotationKind = (kind: string | null): kind is AnnotationKind => ANNOTATION_KINDS.some((k) => k === kind);

function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Error response when the request does not carry the access key. */
function deny(request: Request): Response | null {
  const key = process.env.APP_ACCESS_KEY?.trim();
  if (!key) return json({ error: 'APP_ACCESS_KEY non configurée sur Vercel (redéployez après l’ajout)' }, 503);
  const header = request.headers.get('authorization') ?? '';
  return safeEqual(header, `Bearer ${key}`) ? null : json({ error: 'Clé d’accès invalide' }, 401);
}

/**
 * GET /api/cloud?kind=hands|tournaments|notes|tags|handTags|handTagLinks|rangeLibraries&stamp=<n>&id=<id> → change feed page
 * GET /api/cloud?kind=text&id=<handId>                                → raw hand history (replayer)
 * GET /api/cloud?kind=texts&ids=<id>,<id>…                            → raw hand histories (copy, max 200)
 */
export async function GET(request: Request) {
  const denied = deny(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const kind = params.get('kind');
  const id = params.get('id') ?? '';
  try {
    if (kind === 'text') {
      if (!id) return json({ error: 'id manquant' }, 400);
      const text = await readHandText(id);
      return text === null ? json({ error: 'Main introuvable' }, 404) : json({ id, text });
    }
    if (kind === 'texts') {
      const ids = (params.get('ids') ?? '').split(',').filter((i) => HAND_ID_RE.test(i));
      if (!ids.length || ids.length > MAX_TEXT_IDS) return json({ error: `1 à ${MAX_TEXT_IDS} ids attendus` }, 400);
      return json(await readHandTexts(ids));
    }
    if (!FEED_KINDS.includes(kind as CloudKind)) return json({ error: 'kind invalide' }, 400);
    const stamp = Number(params.get('stamp') ?? 0);
    const page = await readChanges(kind as CloudKind, { stamp: Number.isFinite(stamp) ? stamp : 0, id }, PAGE_SIZE);
    return json(page);
  } catch (err) {
    console.error('[cloud]', err);
    return json({ error: 'Base cloud indisponible' }, 502);
  }
}

/** POST /api/cloud?kind=notes|tags|handTags|handTagLinks|rangeLibraries, body `{ rows }` → records edited on the PWA (most recent edit wins). */
export async function POST(request: Request) {
  const denied = deny(request);
  if (denied) return denied;
  const kind = new URL(request.url).searchParams.get('kind');
  if (!isAnnotationKind(kind)) return json({ error: 'kind invalide' }, 400);
  const body: unknown = await request.json().catch(() => null);
  const input = typeof body === 'object' && body !== null && 'rows' in body ? body.rows : null;
  if (!Array.isArray(input) || !input.length || input.length > MAX_ANNOTATIONS) {
    return json({ error: `1 à ${MAX_ANNOTATIONS} lignes attendues` }, 400);
  }
  const sanitize: (row: unknown) => AnnotationRecord | null = ANNOTATION_SANITIZERS[kind];
  const rows = input.map(sanitize);
  if (rows.some((r) => !r)) return json({ error: 'Ligne invalide' }, 400);
  try {
    await writeAnnotations(kind, rows as AnnotationRecord[]);
    return json({ count: rows.length });
  } catch (err) {
    console.error('[cloud]', err);
    return json({ error: 'Base cloud indisponible' }, 502);
  }
}
