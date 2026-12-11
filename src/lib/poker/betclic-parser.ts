import { parseAmount, parseHand, type ParseResult } from './winamax-parser';

const HEADER_MARK = '*** HEADER ***';
const SEAT_RE = /^Seat (\d+): (.+) \(€?\s*([\d.,]+)\s*€?\)(?:\s*\[([^\]]*)\])?$/;
const HOLE_RE = /^(.+): \[([^\]]+)\]$/;
const ACTION_LINE_RE = /^(?:\d{1,2}:\d{2}:\d{2} - )?(.+): (.+)$/;
const POST_RE = /^Posts (SB|BB|Small Blind|Big Blind|Ante|Straddle)\b\D*([\d.,]+)/i;
const SHOW_RE = /^(.+?) shows \[([^\]]+)\](?:\s*\(([^)]*)\))?/;
const WIN_RE = /^(.+?) wins .*?([\d.,]+)\s*€?$/;
const POST_KINDS: Record<string, string> = {
  sb: 'small blind',
  'small blind': 'small blind',
  bb: 'big blind',
  'big blind': 'big blind',
  ante: 'ante',
  straddle: 'straddle',
};

export function isBetclicHistory(text: string): boolean {
  return text.replace(/^\uFEFF/, '').trimStart().startsWith(HEADER_MARK);
}

const cents = (raw: string) => Math.round(parseAmount(raw.replace(/[^\d.,]/g, '')) * 100);
const euros = (c: number) => `${(c / 100).toFixed(2)}€`;

/**
 * Rewrites one Betclic cash game hand in the Winamax format so the Winamax parser and replayer
 * can read it. Returns null for unsupported hands (non cash game, malformed header).
 */
export function betclicToWinamax(block: string): string | null {
  const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = new Map<string, string>();
  const seats: { seat: number; name: string; stack: number; tags: string[] }[] = [];
  const holeCards = new Map<string, string>();
  const posts: string[] = [];
  const body: string[] = [];
  const collects: string[] = [];
  const stacks = new Map<string, number>();
  let streetContrib = new Map<string, number>();
  let streetMax = 0;
  let section = '';

  const put = (player: string, amount: number) => {
    stacks.set(player, (stacks.get(player) ?? 0) - amount);
    streetContrib.set(player, (streetContrib.get(player) ?? 0) + amount);
    streetMax = Math.max(streetMax, streetContrib.get(player)!);
  };

  const convertAction = (player: string, action: string) => {
    const allInTag = /all[- ]?in/i.test(action);
    const already = streetContrib.get(player) ?? 0;
    const post = POST_RE.exec(action);
    let line: string | null = null;
    if (post) {
      const kind = POST_KINDS[post[1].toLowerCase()];
      const amount = cents(post[2]);
      if (kind === 'ante') stacks.set(player, (stacks.get(player) ?? 0) - amount);
      else put(player, amount);
      line = `${player} posts ${kind} ${euros(amount)}`;
    } else if (/^Folds/i.test(action)) return body.push(`${player} folds`);
    else if (/^Checks/i.test(action)) return body.push(`${player} checks`);
    else {
      let m: RegExpExecArray | null;
      let kind: 'call' | 'bet' | 'raise' | null = null;
      let to = 0;
      if ((m = /^Calls\D*([\d.,]+)/i.exec(action))) {
        kind = 'call';
        to = already + cents(m[1]);
      } else if ((m = /^Bets\D*([\d.,]+)/i.exec(action))) {
        kind = 'bet';
        to = already + cents(m[1]);
      } else if ((m = /^Raises\b.*?to\D*([\d.,]+)/i.exec(action))) {
        kind = 'raise';
        to = cents(m[1]);
      } else if (allInTag) {
        // Bare all-in: the whole remaining stack goes in.
        to = already + Math.max(0, stacks.get(player) ?? 0);
        kind = to <= streetMax ? 'call' : streetMax === 0 ? 'bet' : 'raise';
      }
      if (!kind) return;
      const previousMax = streetMax;
      put(player, to - already);
      if (kind === 'call') line = `${player} calls ${euros(to - already)}`;
      else if (kind === 'bet') line = `${player} bets ${euros(to - already)}`;
      else line = `${player} raises ${euros(to - previousMax)} to ${euros(to)}`;
    }
    if (allInTag || (stacks.get(player) ?? 1) <= 0) line += ' and is all-in';
    (post ? posts : body).push(line);
  };

  for (const line of lines) {
    if (/^-{3,}$/.test(line)) continue;
    if (line.startsWith('*** ')) {
      section = /^\*\*\* ([A-Z -]+?) \*\*\*/.exec(line)?.[1] ?? '';
      if (section === 'FLOP' || section === 'TURN' || section === 'RIVER') {
        streetContrib = new Map();
        streetMax = 0;
        body.push(line);
      } else if (section === 'SHOWDOWN') body.push('*** SHOW DOWN ***');
      continue;
    }
    switch (section) {
      case 'HEADER': {
        const i = line.indexOf(':');
        if (i > 0) header.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
        break;
      }
      case 'PLAYERS': {
        const m = SEAT_RE.exec(line);
        if (!m) break;
        const stack = cents(m[3]);
        seats.push({ seat: +m[1], name: m[2], stack, tags: (m[4] ?? '').split(/\s+/).filter(Boolean) });
        stacks.set(m[2], stack);
        break;
      }
      case 'HOLE CARDS': {
        const m = HOLE_RE.exec(line);
        if (m) holeCards.set(m[1], m[2]);
        break;
      }
      case 'SHOWDOWN': {
        const m = SHOW_RE.exec(line);
        if (m) body.push(`${m[1]} shows [${m[2]}]${m[3] ? ` (${m[3]})` : ''}`);
        break;
      }
      case 'SUMMARY': {
        const m = WIN_RE.exec(line);
        if (m) collects.push(`${m[1]} collected ${euros(cents(m[2]))} from pot`);
        break;
      }
      default: {
        const m = ACTION_LINE_RE.exec(line);
        if (m && stacks.has(m[1])) convertAction(m[1], m[2]);
      }
    }
  }

  if (!/cash/i.test(header.get('game mode') ?? '')) return null;
  const id = header.get('hand id');
  const date = /(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(header.get('date & time') ?? '');
  const [sb, bb] = (header.get('blinds') ?? '').match(/[\d.,]+/g) ?? [];
  if (!id || !date || !sb || !bb) return null;

  const gameType = header.get('game type') ?? '';
  const variant = /omaha/i.test(gameType) ? 'Omaha' : 'Holdem';
  const structure = /^PL|pot limit/i.test(gameType) ? 'pot limit' : /^FL|fixed limit/i.test(gameType) ? 'fixed limit' : 'no limit';
  const tableName = header.get('game name') || header.get('table id') || 'Betclic';
  // Left out when the name does not say it: the replayer then sizes the table from the occupied seats.
  const tableSize = /(\d+)\s*max/i.exec(tableName)?.[1];
  const button = seats.find((s) => s.tags.includes('BTN'))?.seat ?? 0;
  const hero = seats.find((s) => s.tags.includes('Hero'))?.name;
  const heroCards = hero && holeCards.get(hero);
  const rake = cents(header.get('rake') ?? '0');
  const totalPot = header.get('total pot');

  return [
    `Winamax Poker - CashGame - HandId: #${id} - ${variant} ${structure} (${euros(cents(sb))}/${euros(cents(bb))}) - ${date[1]}/${date[2]}/${date[3]} ${date[4]} UTC`,
    `Table: '${tableName}'${tableSize ? ` ${tableSize}-max` : ''} (real money) Seat #${button} is the button`,
    ...seats.map((s) => `Seat ${s.seat}: ${s.name} (${euros(s.stack)})`),
    '*** ANTE/BLINDS ***',
    ...posts,
    ...(heroCards ? [`Dealt to ${hero} [${heroCards}]`] : []),
    '*** PRE-FLOP ***',
    ...body,
    ...collects,
    '*** SUMMARY ***',
    ...(totalPot ? [`Total pot ${euros(cents(totalPot))} | ${rake > 0 ? `Rake ${euros(rake)}` : 'No rake'}`] : []),
  ].join('\n');
}

export function parseBetclicFile(text: string, sourceFile: string): ParseResult {
  const result: ParseResult = { hands: [], texts: [], tournaments: [], errors: [] };
  const blocks = text.replace(/^\uFEFF/, '').split(/^(?=\*\*\* HEADER \*\*\*)/m);
  for (const raw of blocks) {
    if (!raw.startsWith(HEADER_MARK)) continue;
    const block = raw.replace(/(?:\s*-{3,}\s*)+$/, '').trim();
    try {
      const converted = betclicToWinamax(block);
      const hand = converted && parseHand(converted, sourceFile, 'betclic');
      if (hand) {
        result.hands.push(hand);
        result.texts.push({ id: hand.id, text: block });
      }
    } catch (err) {
      result.errors.push({ handId: /^Hand ID:\s*(\S+)/m.exec(block)?.[1], message: (err as Error).message });
    }
  }
  return result;
}
