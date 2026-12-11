import { describe, expect, it } from 'vitest';
import { buildReplay } from '../actionEngine';
import { isBetclicHistory, parseBetclicFile } from '../betclic-parser';
import { filterHands } from '../filters';

const FILE = `*** HEADER ***
Site: Betclic.fr
Game Mode: Cash Game
Game Type: NL Texas Hold'em
Game Name: NLHE 0.02/0.05 6 Max
Game ID: 01M98323DHXWJ9SYDSDRA08QQP
Hand ID: 01M98K9AEH0JQZGMM1WX719SCJ
Date & Time: 2026-12-07 15:52:15 (UTC)
Table ID: 01M98323DHBE9D0MP99SHHDH9K
Blinds: €0.02/€0.05
Total Pot: €0.43
Rake: €0.01
*** PLAYERS ***
Seat 1: Soupat69 (€5.00)
Seat 2: MaxDr644 (€6.31) [Hero]
Seat 3: BesTCliK (€5.44) [BTN]
Seat 5: jersav (€6.52) [SB]
Seat 6: driktony (€5.00) [BB]
*** HOLE CARDS ***
MaxDr644: [8h 2d]
*** PRE-FLOP ***
15:52:15 - jersav: Posts SB €0.02
15:52:15 - driktony: Posts BB €0.05
15:52:17 - Soupat69: Folds
15:52:20 - MaxDr644: Folds
15:52:23 - BesTCliK: Raises to €0.10
15:52:26 - jersav: Folds
15:52:28 - driktony: Calls €0.05
*** FLOP *** [6c 9c 7s]
15:52:30 - MaxDr644: Sits out
15:52:35 - driktony: Bets €0.21
15:52:41 - BesTCliK: Folds
*** SUMMARY ***
driktony wins main pot of €0.42

------------

*** HEADER ***
Site: Betclic.fr
Game Mode: Cash Game
Game Type: NL Texas Hold'em
Game Name: NLHE 0.02/0.05 6 Max
Game ID: 01M986K8KCF2CRK5WPXV12V2XJ
Hand ID: 01M98K79N6HXPK1Q4TFCMF7MMJ
Date & Time: 2026-12-07 15:51:09 (UTC)
Table ID: 01M986K8KCZ577C9EWGKMAK8XS
Blinds: €0.02/€0.05
Total Pot: €1.11
Rake: €0.06
*** PLAYERS ***
Seat 1: maestro18 (€6.63) [BTN]
Seat 2: MaxDr644 (€5.00) [SB Hero]
Seat 4: driktony (€5.37) [BB]
Seat 5: Soupat69 (€6.28)
Seat 6: BesTCliK (€9.45)
*** HOLE CARDS ***
maestro18: [Ks 8d]
MaxDr644: [Qs Kh]
*** PRE-FLOP ***
15:51:09 - MaxDr644: Posts SB €0.02
15:51:09 - driktony: Posts BB €0.05
15:51:30 - Soupat69: Sits out
15:51:30 - Soupat69: Folds
15:51:31 - Soupat69: Sits in
15:51:33 - BesTCliK: Folds
15:51:37 - maestro18: Calls €0.05
15:51:48 - MaxDr644: Raises to €0.21
15:51:53 - driktony: Sits in
15:52:00 - driktony: Folds
15:52:01 - maestro18: Calls €0.16
*** FLOP *** [Tc 9s 3d]
15:52:09 - MaxDr644: Checks
15:52:10 - maestro18: Checks
*** TURN *** [Tc 9s 3d 4s]
15:52:18 - MaxDr644: Bets €0.16
15:52:20 - maestro18: Raises to €0.32
15:52:24 - MaxDr644: Calls €0.16
*** RIVER *** [Tc 9s 3d 4s Qh]
15:52:27 - MaxDr644: Checks
15:52:31 - maestro18: Checks
*** SHOWDOWN ***
MaxDr644 shows [Qs Kh] (Pair) [Qs Qh Kh Tc 9s]
maestro18 shows [Ks 8d] (High Card) [Ks Qh Tc 9s 8d]
*** SUMMARY ***
MaxDr644 wins main pot of €1.05

------------

*** HEADER ***
Site: Betclic.fr
Game Mode: Cash Game
Game Type: NL Texas Hold'em
Game Name: NLHE 0.02/0.05 6 Max
Game ID: 01M98323DHXWJ9SYDSDRA08QQP
Hand ID: 01M98K527S0241WK1W7099DFC6
Date & Time: 2026-12-07 15:49:56 (UTC)
Table ID: 01M98323DHBE9D0MP99SHHDH9K
Blinds: €0.02/€0.05
Total Pot: €4.94
Rake: €0.10
*** PLAYERS ***
Seat 1: Soupat69 (€5.60) [SB]
Seat 2: MaxDr644 (€5.00) [BB Hero]
Seat 3: BesTCliK (€5.46)
Seat 5: jersav (€6.24)
Seat 6: driktony (€5.00) [BTN]
*** HOLE CARDS ***
MaxDr644: [Kd 8d]
*** PRE-FLOP ***
15:49:56 - Soupat69: Posts SB €0.02
15:49:56 - MaxDr644: Posts BB €0.05
15:50:02 - BesTCliK: Folds
15:50:06 - jersav: Folds
15:50:08 - driktony: Raises to €0.12
15:50:10 - Soupat69: Calls €0.10
15:50:30 - MaxDr644: Calls €0.07
*** FLOP *** [8h 4h Kc]
15:50:33 - Soupat69: Checks
15:50:39 - MaxDr644: Bets €0.12
15:50:42 - driktony: Folds
15:50:45 - Soupat69: Raises to €0.26
15:50:47 - MaxDr644: Calls €0.14
*** TURN *** [8h 4h Kc 7c]
15:51:04 - Soupat69: Bets €0.55
15:51:07 - MaxDr644: Calls €0.55
*** RIVER *** [8h 4h Kc 7c 4c]
15:51:16 - Soupat69: Bets €0.57
15:51:24 - MaxDr644: Raises to €2.39
15:51:27 - Soupat69: Folds
*** SUMMARY ***
MaxDr644 wins main pot of €4.84
`;

describe('parseBetclicFile', () => {
  const { hands, texts, errors } = parseBetclicFile(FILE, 'betclic.txt');
  const [folded, showdown, riverRaise] = hands;

  it('detects and reads every hand', () => {
    expect(isBetclicHistory(FILE)).toBe(true);
    expect(errors).toEqual([]);
    expect(hands).toHaveLength(3);
    expect(texts[0].text.startsWith('*** HEADER ***')).toBe(true);
    expect(texts[0].text).not.toContain('------------');
  });

  it('maps header fields', () => {
    expect(folded).toMatchObject({
      id: '01M98K9AEH0JQZGMM1WX719SCJ',
      room: 'betclic',
      gameType: 'cash',
      limit: 'NL5',
      maxSeats: 6,
      smallBlind: 0.02,
      bigBlind: 0.05,
      hero: 'MaxDr644',
      heroCards: ['8h', '2d'],
      timestamp: Date.UTC(2026, 11, 7, 15, 52, 15),
      net: 0,
      rake: 0.01,
      pot: 0.43,
    });
  });

  it('leaves the table size out when the game name does not give it', () => {
    const unnamed = parseBetclicFile(FILE.replaceAll('NLHE 0.02/0.05 6 Max', 'NLHE 0.02/0.05'), 'betclic.txt');
    expect(unnamed.errors).toEqual([]);
    expect(unnamed.hands).toHaveLength(3);
    expect(unnamed.hands[0]).not.toHaveProperty('maxSeats');
    expect(buildReplay(unnamed.texts[2].text)!.maxSeats).toBe(6);
  });

  it('computes results', () => {
    expect(showdown).toMatchObject({
      heroPosition: 'SB',
      invested: 0.53,
      collected: 1.05,
      net: 0.52,
      showdown: true,
      wonAtShowdown: true,
      pfr: true,
      board: ['Tc', '9s', '3d', '4s', 'Qh'],
    });
    expect(riverRaise).toMatchObject({ heroPosition: 'BB', invested: 3.32, collected: 4.84, net: 1.52, heroRake: 0.1 });
  });

  it('feeds the room filter', () => {
    const filters = { date: 'all', game: 'all', limit: 'all' } as const;
    expect(filterHands(hands, { ...filters, room: 'betclic' })).toHaveLength(3);
    expect(filterHands(hands, { ...filters, room: 'winamax' })).toHaveLength(0);
  });

  it('replays the original Betclic text', () => {
    const replay = buildReplay(texts[2].text)!;
    expect(replay.maxSeats).toBe(6);
    expect(replay.steps.some((s) => /^MaxDr644 relance à 2,39/.test(s.message))).toBe(true);
    const showdownReplay = buildReplay(texts[1].text)!;
    expect(showdownReplay.streetStarts.showdown).toBeDefined();
  });
});
