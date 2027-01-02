import { describe, expect, it } from 'vitest';
import { createEmptyStatCounters, evaluatePlayerProfile, TAGGING_CONFIG } from '../player-tagging';
import { configWith, PROFILE_RULES, RULE_KEYS, rulesOf, sanitizeRules, summarizeRules } from '../profile-rules';

const { confidence, earlyRec, rec, nit, regAggro, regPassive } = TAGGING_CONFIG;
/** 100 hands 6-handed, 22 / 18: a solid regular by default. */
const counters = {
  ...createEmptyStatCounters(),
  handsNoHU: 100,
  activeSeatsSum: 600,
  vpipCount: 22,
  pfrCount: 18,
  postflopBets: 25,
  postflopCalls: 10,
};
const profile = (overrides: Parameters<typeof configWith>[0]) => evaluatePlayerProfile(counters, undefined, configWith(overrides));

describe('profile rules', () => {
  it('shows every threshold of the decision tree, once', () => {
    const all = Object.entries({ confidence, earlyRec, rec, nit, regAggro, regPassive }).flatMap(([section, fields]) => Object.keys(fields).map((field) => `${section}.${field}`));
    expect([...RULE_KEYS].sort()).toEqual(all.sort());
    expect(PROFILE_RULES.flatMap(rulesOf).sort()).toEqual(all.sort());
  });

  it('changes the profile without touching the defaults', () => {
    expect(configWith({})).toEqual(TAGGING_CONFIG);
    expect(profile({}).autoTag).toBe('REG_SOLID');
    expect(profile({ 'rec.normVpip': 20 })).toMatchObject({ autoTag: 'REC_PASSIVE', matchedRules: ['VPIP normalisé ≥ 20 (22)'] });
    expect(profile({ 'nit.maxNormVpip': 22, 'nit.maxNormPfr': 18 }).autoTag).toBe('NIT');
    expect(profile({ 'confidence.minHands': 200 }).autoTag).toBe('UNKNOWN');
    expect(TAGGING_CONFIG.rec.normVpip).toBe(36);
  });

  it('drops what is not a usable change', () => {
    expect(sanitizeRules({ 'rec.normVpip': 36, 'rec.openLimpPct': 250, 'regAggro.minHands': 40.6, 'nit.maxNormPfr': 'x', nope: 3 })).toEqual({
      'rec.openLimpPct': 100,
      'regAggro.minHands': 41,
    });
    expect(sanitizeRules(null)).toEqual({});
  });

  it('sums a profile up with the current values', () => {
    const nitRules = PROFILE_RULES.find((rules) => rules.profile === 'NIT')!;
    expect(summarizeRules(nitRules, { 'nit.maxNormPfr': 12.5 })).toBe('VPIP normalisé ≤ 18 · PFR normalisé ≤ 12,5');
  });
});
