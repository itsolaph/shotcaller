import { createRng, type Rng } from './prng';
import { firingRules, scoreCalls } from './rules';
import type { Call, Cues, Scenario, Site } from './types';

export const RUN_LENGTH = 10;

/** Decision window: 3.0 s for scenarios 1-3, 2.2 s for 4-7, 1.5 s for 8-10. */
export function windowFor(index: number): number {
  if (index < 3) return 3000;
  if (index < 7) return 2200;
  return 1500;
}

/** Split `total` enemies over the given areas, respecting a per-area cap. */
function scatter(rng: Rng, total: number, areas: number, cap = 5): number[] {
  const out = new Array<number>(areas).fill(0);
  let left = total;
  let guard = 0;
  while (left > 0 && guard++ < 100) {
    const i = rng.int(0, areas - 1);
    if ((out[i] ?? 0) < cap) {
      out[i] = (out[i] ?? 0) + 1;
      left--;
    }
  }
  return out;
}

/** Draw one cue set aimed at `target`. It may still fire other rules; the caller rejects those. */
function draw(rng: Rng, target: Call): Cues {
  const site: Site = rng.chance(0.5) ? 'A' : 'B';
  const other: Site = site === 'A' ? 'B' : 'A';
  let attackers = rng.int(2, 5);
  let defenders = rng.int(2, 5);
  let clock = rng.int(10, 60);
  let smokes = rng.int(0, 2);
  let flashes = rng.int(0, 2);
  let cur = 0;
  let oth = 0;
  let mid = 0;

  switch (target) {
    case 'SAVE': {
      if (rng.chance(0.55)) {
        attackers = 2;
        defenders = rng.int(4, 5);
      } else {
        clock = rng.int(5, 9);
        smokes = 0;
        flashes = 0;
      }
      [cur, oth, mid] = scatter(rng, rng.int(1, Math.min(defenders, 5)), 3) as [number, number, number];
      break;
    }
    case 'ROTATE': {
      defenders = rng.int(3, 5);
      cur = rng.int(3, defenders);
      oth = rng.int(0, Math.min(1, defenders - cur));
      mid = rng.int(0, defenders - cur - oth);
      clock = rng.int(25, 60);
      break;
    }
    case 'PEEK': {
      defenders = rng.int(2, 4);
      attackers = rng.int(defenders, 5);
      flashes = rng.int(1, 2);
      cur = rng.int(0, 1);
      oth = rng.int(0, defenders - cur);
      mid = rng.int(0, defenders - cur - oth);
      clock = rng.int(12, 60);
      break;
    }
    case 'FAKE': {
      defenders = rng.int(2, 5);
      const half = Math.floor(defenders / 2);
      cur = rng.int(Math.max(0, half - 1), half);
      oth = Math.min(defenders - cur, cur + rng.int(-1, 1));
      if (oth < 0) oth = 0;
      mid = rng.int(0, Math.max(0, defenders - cur - oth));
      smokes = rng.int(1, 2);
      clock = rng.int(35, 60);
      break;
    }
  }

  const spotted = { A: 0, B: 0, mid };
  spotted[site] = cur;
  spotted[other] = oth;
  return {
    site,
    spotted,
    attackers,
    defenders,
    clock,
    smokes,
    flashes,
    economy: rng.chance(0.7) ? 'full buy' : 'light buy',
  };
}

/** Structural sanity: the invariants every emitted cue set must satisfy. */
export function cuesValid(c: Cues): boolean {
  const total = c.spotted.A + c.spotted.B + c.spotted.mid;
  const inRange = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  return (
    inRange(c.attackers, 2, 5) &&
    inRange(c.defenders, 2, 5) &&
    inRange(c.clock, 5, 60) &&
    inRange(c.smokes, 0, 2) &&
    inRange(c.flashes, 0, 2) &&
    inRange(c.spotted.A, 0, 5) &&
    inRange(c.spotted.B, 0, 5) &&
    inRange(c.spotted.mid, 0, 5) &&
    total <= 5 &&
    total <= c.defenders
  );
}

/** One scenario whose only firing rule is `target`. Rejection sampling; deterministic per rng. */
export function scenarioFor(rng: Rng, target: Call, index: number): Scenario {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const cues = draw(rng, target);
    if (!cuesValid(cues)) continue;
    const firing = firingRules(cues);
    if (firing.length !== 1 || firing[0] !== target) continue;
    return {
      index,
      cues,
      best: target,
      scores: scoreCalls(cues, target),
      windowMs: windowFor(index),
      visualSeed: Math.floor(rng.next() * 2 ** 31),
      midSmoked: cues.spotted.mid === 0 && rng.chance(0.35),
    };
  }
  throw new Error(`could not build a ${target} scenario`);
}

/**
 * Ten scenarios for a seed. The deck holds every call twice plus two wildcards,
 * shuffled, so no run is all one answer and the call mix still varies per day.
 */
export function generateRun(seed: string | number): Scenario[] {
  const rng = createRng(seed);
  const calls: Call[] = ['PEEK', 'ROTATE', 'SAVE', 'FAKE'];
  const deck: Call[] = [...calls, ...calls, rng.pick(calls), rng.pick(calls)];
  rng.shuffle(deck);
  return deck.map((target, index) => scenarioFor(rng, target, index));
}
