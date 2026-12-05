import { summarize } from './scoring';
import type { Decision } from './types';

export type Archetype = 'Aggressor' | 'Strategist' | 'Anchor' | 'Gambler';

export interface Profile {
  archetype: Archetype;
  /** The stat that decided the archetype, one short line. */
  stat: string;
  blurb: string;
}

const BLURBS: Record<Archetype, string> = {
  Aggressor: 'You take space first and ask questions later.',
  Strategist: 'You read where they stacked and went where they were not.',
  Anchor: 'You keep the guns alive and live for the next round.',
  Gambler: 'Fast hands. The reads will follow.',
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/**
 * Archetype from the call distribution.
 * 1. Gambler: at most 40% best calls, at least 5 calls made, and on average
 *    in the first half of the window (lowest accuracy, fastest hands).
 * 2. Otherwise the biggest of: PEEK calls (Aggressor), correct FAKE + ROTATE calls
 *    (Strategist), SAVE calls (Anchor). Ties go Strategist, Aggressor, Anchor.
 * 3. No calls at all: Anchor (the team held). All counts zero otherwise: Gambler.
 */
export function profileFor(decisions: readonly Decision[]): Profile {
  const s = summarize(decisions);
  const pct = Math.round(s.accuracy * 100);
  const peeks = decisions.filter((d) => d.call === 'PEEK').length;
  const saves = decisions.filter((d) => d.call === 'SAVE').length;
  const reads = decisions.filter(
    (d) => (d.call === 'FAKE' || d.call === 'ROTATE') && d.base === 100,
  ).length;
  const n = decisions.length;
  const make = (archetype: Archetype, stat: string): Profile => ({ archetype, stat, blurb: BLURBS[archetype] });

  if (s.callsMade === 0) return make('Anchor', `No calls in ${n} rounds`);

  if (
    s.accuracy <= 0.4 &&
    s.callsMade >= 5 &&
    s.avgDecisionFraction !== null &&
    s.avgDecisionFraction < 0.5 &&
    s.avgDecisionMs !== null
  ) {
    return make('Gambler', `${pct}% right at ${seconds(s.avgDecisionMs)} a call`);
  }

  const ranked: [Archetype, number, string][] = [
    ['Strategist', reads, reads === 1 ? '1 correct fake or rotate' : `${reads} correct fakes and rotates`],
    ['Aggressor', peeks, `PEEK called ${peeks} of ${n}`],
    ['Anchor', saves, `SAVE called ${saves} of ${n}`],
  ];
  let top = ranked[0] as [Archetype, number, string];
  for (const r of ranked) if (r[1] > top[1]) top = r;
  if (top[1] === 0) {
    return make('Gambler', `${pct}% right at ${seconds(s.avgDecisionMs ?? 0)} a call`);
  }
  return make(top[0], top[2]);
}
