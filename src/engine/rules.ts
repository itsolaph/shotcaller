// The decision rules. Every rule reads only cues printed on the board:
// the pushing site (circled letter + ink arrow), red pucks at A / B / mid,
// the "4 v 3" alive tally, the round clock and the utility magnets.
//
// Scoring per scenario: best call = 100, defensible call = 50, wrong call = 0.
// The generator only emits scenarios where EXACTLY ONE best-rule fires,
// so the tie-break order below exists for documentation and arbitrary states only.

import type { Base, Call, Cues, Site } from './types';

export const otherSite = (s: Site): Site => (s === 'A' ? 'B' : 'A');
export const enemiesAtCurrent = (c: Cues): number => c.spotted[c.site];
export const enemiesAtOther = (c: Cues): number => c.spotted[otherSite(c.site)];
export const noUtility = (c: Cues): boolean => c.smokes === 0 && c.flashes === 0;

// ---- Best-call rules -------------------------------------------------------

/**
 * SAVE: the round is lost either way, so keep the weapons for the next one.
 * Fires when we are down to 2 or fewer against 4 or more,
 * or when there are under 10 seconds left and no utility to make a late hit work.
 */
export function saveRule(c: Cues): boolean {
  return (c.attackers <= 2 && c.defenders >= 4) || (c.clock < 10 && noUtility(c));
}

/**
 * ROTATE: the site we are pushing is stacked (3+ seen) while the other site shows
 * at most 1, and there are at least 25 seconds to walk there.
 */
export function rotateRule(c: Cues): boolean {
  return enemiesAtCurrent(c) >= 3 && enemiesAtOther(c) <= 1 && c.clock >= 25;
}

/**
 * PEEK: the site in front of us shows at most 1 enemy, we are not down on numbers,
 * and we still hold a flash to take the fight on our terms.
 */
export function peekRule(c: Cues): boolean {
  return enemiesAtCurrent(c) <= 1 && c.attackers >= c.defenders && c.flashes >= 1;
}

/**
 * FAKE: the defence is split evenly (A and B differ by at most 1), we have a smoke
 * to sell the fake with, and 35+ seconds to fake one site and hit the other.
 */
export function fakeRule(c: Cues): boolean {
  return Math.abs(c.spotted.A - c.spotted.B) <= 1 && c.smokes >= 1 && c.clock >= 35;
}

/** Tie-break order when several rules fire (never emitted by the generator). */
export const PRIORITY: readonly Call[] = ['SAVE', 'ROTATE', 'PEEK', 'FAKE'];

const RULES: Record<Call, (c: Cues) => boolean> = {
  SAVE: saveRule,
  ROTATE: rotateRule,
  PEEK: peekRule,
  FAKE: fakeRule,
};

/** All calls whose best-rule fires, in priority order. */
export function firingRules(c: Cues): Call[] {
  return PRIORITY.filter((call) => RULES[call](c));
}

// ---- Partial credit (defensible = 50) --------------------------------------
// Each entry answers: "the best call was X; is call Y still a defensible read?"

const PARTIAL: Record<Call, Partial<Record<Call, (c: Cues) => boolean>>> = {
  SAVE: {
    // Outnumbered with time to spare: slipping away to the quiet site keeps the guns alive.
    ROTATE: (c) => c.attackers <= 2 && c.defenders >= 4 && c.clock >= 20,
  },
  ROTATE: {
    // Smoking the stacked site on the way out still lands us on the light one.
    FAKE: (c) => c.smokes >= 1,
    // Down on numbers into a stacked site: giving it up is cautious, not wrong.
    SAVE: (c) => c.attackers < c.defenders,
  },
  PEEK: {
    // The other site is just as light: still a take, only slower.
    ROTATE: (c) => enemiesAtOther(c) <= 1,
    // A fake into a light site works if there is time to finish it.
    FAKE: (c) => c.smokes >= 1 && c.clock >= 20,
  },
  FAKE: {
    // Going straight to the lighter (or equal) site without the pull is half the play.
    ROTATE: (c) => enemiesAtOther(c) <= enemiesAtCurrent(c),
    // A light site in front can be peeked, but without the flash or the numbers it is a coin flip.
    PEEK: (c) => enemiesAtCurrent(c) <= 1,
  },
};

/** Score all four calls for a cue set whose best call is `best`. */
export function scoreCalls(c: Cues, best: Call): Record<Call, Base> {
  const out = { PEEK: 0, ROTATE: 0, SAVE: 0, FAKE: 0 } as Record<Call, Base>;
  for (const call of PRIORITY) {
    if (call === best) out[call] = 100;
    else out[call] = PARTIAL[best][call]?.(c) ? 50 : 0;
  }
  return out;
}

/** Best call by priority, or null when no rule fires. */
export function bestCall(c: Cues): Call | null {
  return firingRules(c)[0] ?? null;
}
