// What the board shows after a call. Derived from the call and its score only,
// so the fast-forward always agrees with the note and the points.

import { otherSite } from './rules';
import type { Call, Scenario, Site } from './types';

export type OutcomeKind = 'taken' | 'trade' | 'wipe' | 'saved' | 'conceded' | 'frozen';

export interface Outcome {
  kind: OutcomeKind;
  /** Where the team ends up fighting (null for SAVE / no call). */
  target: Site | null;
  /** How many of our pucks are knocked off the board. */
  blueLost: number;
  /** How many spotted red pucks at the target are knocked off. */
  redLost: number;
}

export function outcomeFor(s: Scenario, call: Call | null): Outcome {
  const c = s.cues;
  if (call === null) {
    return { kind: 'frozen', target: c.site, blueLost: c.attackers, redLost: 0 };
  }
  const base = s.scores[call];
  if (call === 'SAVE') {
    return { kind: base === 100 ? 'saved' : 'conceded', target: null, blueLost: 0, redLost: 0 };
  }
  const target: Site = call === 'PEEK' ? c.site : otherSite(c.site);
  const reds = c.spotted[target];
  if (base === 100) {
    return { kind: 'taken', target, blueLost: reds > 0 ? 1 : 0, redLost: reds };
  }
  if (base === 50) {
    return {
      kind: 'trade',
      target,
      blueLost: Math.min(c.attackers, Math.max(1, Math.ceil(c.attackers / 2))),
      redLost: Math.ceil(reds / 2),
    };
  }
  return { kind: 'wipe', target, blueLost: c.attackers, redLost: Math.min(reds, 1) };
}
