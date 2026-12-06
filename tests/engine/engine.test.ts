import { describe, expect, it } from 'vitest';
import { createRng, hashString, localDay, mulberry32 } from '../../src/engine/prng';
import { cuesValid, generateRun, RUN_LENGTH, windowFor } from '../../src/engine/generator';
import { firingRules, scoreCalls } from '../../src/engine/rules';
import { decide, MAX_PER_SCENARIO, points, speedFactor, summarize } from '../../src/engine/scoring';
import { profileFor } from '../../src/engine/profile';
import { coachNote, NO_CALL_NOTE, NOTE_MAX } from '../../src/engine/notes';
import { outcomeFor } from '../../src/engine/outcome';
import { frameAt } from '../../src/engine/choreo';
import { aiCall } from '../../src/engine/ai';
import { DEFEND, HIDE, SPAWN_SLOTS, STAGING, TAKE, VIEW_H, VIEW_W, type Pt } from '../../src/engine/map';
import { CALLS, type Call, type Cues, type Decision, type Scenario } from '../../src/engine/types';

const SEEDS = 10_000;

describe('prng', () => {
  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('hashes strings stably', () => {
    expect(hashString('2026-12-06')).toBe(hashString('2026-12-06'));
    expect(hashString('2026-12-06')).not.toBe(hashString('2026-12-07'));
  });

  it('formats the local day, not UTC', () => {
    // 23:30 local on Dec 31 must stay Dec 31 whatever the timezone.
    expect(localDay(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
    expect(localDay(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01');
  });
});

describe('generator determinism', () => {
  it('same seed gives the same ten scenarios in the same order', () => {
    const a = generateRun('2026-12-06');
    const b = generateRun('2026-12-06');
    expect(a).toHaveLength(RUN_LENGTH);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('different days give different runs', () => {
    const a = JSON.stringify(generateRun('2026-12-06'));
    const b = JSON.stringify(generateRun('2026-12-07'));
    expect(a).not.toBe(b);
  });

  it('ramps the decision window 3.0 / 2.2 / 1.5 s', () => {
    expect([...Array(10).keys()].map(windowFor)).toEqual([
      3000, 3000, 3000, 2200, 2200, 2200, 2200, 1500, 1500, 1500,
    ]);
    generateRun('x').forEach((s, i) => expect(s.windowMs).toBe(windowFor(i)));
  });
});

describe(`every scenario over ${SEEDS} seeds`, () => {
  const runs: Scenario[][] = [];
  for (let i = 0; i < SEEDS; i++) runs.push(generateRun(`seed-${i}`));
  const all = runs.flat();

  it('has exactly one best call, and it is the one the rules name', () => {
    let bad = 0;
    for (const s of all) {
      const firing = firingRules(s.cues);
      if (firing.length !== 1 || firing[0] !== s.best) bad++;
      const hundreds = CALLS.filter((c) => s.scores[c] === 100);
      if (hundreds.length !== 1 || hundreds[0] !== s.best) bad++;
    }
    expect(bad).toBe(0);
  });

  it('only uses visible, in-range cues (spotted never exceeds defenders alive)', () => {
    expect(all.every((s) => cuesValid(s.cues))).toBe(true);
  });

  it('scores every call as 0, 50 or 100', () => {
    let bad = 0;
    for (const s of all) for (const c of CALLS) if (![0, 50, 100].includes(s.scores[c])) bad++;
    expect(bad).toBe(0);
  });

  it('mixes all four calls in every run', () => {
    for (const run of runs.slice(0, 500)) {
      const bests = new Set(run.map((s) => s.best));
      expect(bests.size).toBe(4);
    }
  });

  it('writes a short note from real cues for every call', () => {
    const problems: string[] = [];
    for (const s of all) {
      for (const c of CALLS) {
        const note = coachNote(s, c);
        if (note.length > NOTE_MAX) problems.push(`too long: ${note}`);
        if (note === NO_CALL_NOTE) problems.push(`generic note for ${s.best}/${c}`);
        // Every note cites a count, a score line or the clock.
        if (!/\d|nobody|one|two|three|four|five/i.test(note)) problems.push(`no cue: ${note}`);
      }
    }
    expect(problems.slice(0, 5)).toEqual([]);
  });
});

describe('rules', () => {
  const base: Cues = {
    site: 'B',
    spotted: { A: 0, B: 4, mid: 0 },
    attackers: 5,
    defenders: 5,
    clock: 40,
    smokes: 0,
    flashes: 0,
    economy: 'full buy',
  };
  it('ROTATE: current site 4, other 0, 40s', () => {
    expect(firingRules(base)).toEqual(['ROTATE']);
    expect(coachNote({ ...fake(base, 'ROTATE') }, 'ROTATE')).toBe('B had four. Rotating to A was free.');
  });
  it('SAVE: 2 v 4', () => {
    expect(firingRules({ ...base, attackers: 2, defenders: 4, clock: 20 })).toContain('SAVE');
  });
  it('SAVE: under 10 s with no utility', () => {
    expect(firingRules({ ...base, spotted: { A: 1, B: 1, mid: 0 }, clock: 8 })).toEqual(['SAVE']);
  });
  it('PEEK: light site, numbers, flash', () => {
    expect(firingRules({ ...base, spotted: { A: 3, B: 1, mid: 0 }, flashes: 1, clock: 20 })).toEqual(['PEEK']);
  });
  it('FAKE: even split, smoke, 35+ s', () => {
    expect(firingRules({ ...base, spotted: { A: 2, B: 2, mid: 0 }, smokes: 1 })).toEqual(['FAKE']);
  });
});

function fake(cues: Cues, best: Call): Scenario {
  return { index: 0, cues, best, scores: scoreCalls(cues, best), windowMs: 3000, visualSeed: 1, midSmoked: false };
}

describe('scoring', () => {
  it('speed factor runs 1.5 at instant to 1.0 at the buzzer', () => {
    expect(speedFactor(0, 3000)).toBe(1.5);
    expect(speedFactor(3000, 3000)).toBe(1);
    expect(speedFactor(1500, 3000)).toBeCloseTo(1.25);
    expect(speedFactor(9999, 3000)).toBe(1);
  });

  it('rounds base x speed', () => {
    expect(points(100, 0, 1500)).toBe(150);
    expect(points(50, 750, 1500)).toBe(63);
    expect(points(0, 0, 1500)).toBe(0);
  });

  it('a run is bounded by 0..1500', () => {
    const rng = createRng('bounds');
    for (let r = 0; r < 300; r++) {
      const run = generateRun(`b-${r}`);
      const ds = run.map((s) => {
        const call = rng.chance(0.1) ? null : rng.pick(CALLS);
        return decide(s, call, rng.next() * s.windowMs);
      });
      const total = summarize(ds).total;
      expect(total).toBeGreaterThanOrEqual(0);
      expect(total).toBeLessThanOrEqual(1500);
      for (const d of ds) expect(d.points).toBeLessThanOrEqual(MAX_PER_SCENARIO);
    }
    const perfect = generateRun('max').map((s) => decide(s, s.best, 0));
    expect(summarize(perfect).total).toBe(1500);
  });

  it('no call scores zero with the full window as its time', () => {
    const s = generateRun('nc')[0] as Scenario;
    const d = decide(s, null, 123);
    expect(d.points).toBe(0);
    expect(d.elapsedMs).toBe(s.windowMs);
    expect(coachNote(s, null)).toBe('No call. The team froze.');
  });
});

describe('profile', () => {
  const run = generateRun('profile');
  const play = (pick: (s: Scenario) => Call | null, frac = 0.6): Decision[] =>
    run.map((s) => decide(s, pick(s), s.windowMs * frac));

  it('Aggressor when PEEK dominates', () => {
    const p = profileFor(play((s) => (s.best === 'SAVE' ? 'SAVE' : 'PEEK')));
    expect(p.archetype).toBe('Aggressor');
    expect(p.stat).toMatch(/^PEEK called \d+ of 10$/);
  });

  it('Strategist when correct fakes and rotates dominate', () => {
    const p = profileFor(play((s) => s.best));
    expect(p.archetype).toBe('Strategist');
    expect(p.stat).toMatch(/correct fake/);
  });

  it('Anchor when SAVE dominates', () => {
    const p = profileFor(play(() => 'SAVE'));
    expect(p.archetype).toBe('Anchor');
    expect(p.stat).toBe('SAVE called 10 of 10');
  });

  it('Gambler when fast and mostly wrong', () => {
    const wrong = (s: Scenario): Call => (CALLS.find((c) => s.scores[c] === 0) ?? 'SAVE');
    const p = profileFor(play(wrong, 0.2));
    expect(p.archetype).toBe('Gambler');
    expect(p.stat).toMatch(/% right at \d\.\d\d s a call$/);
  });

  it('no calls at all reads as an Anchor that never moved', () => {
    expect(profileFor(play(() => null)).archetype).toBe('Anchor');
  });
});

describe('outcome and choreography', () => {
  it('outcome agrees with the score', () => {
    for (const s of generateRun('oc')) {
      expect(outcomeFor(s, s.best).kind).toMatch(/taken|saved/);
      expect(outcomeFor(s, null).kind).toBe('frozen');
    }
  });

  it('frames are pure: same inputs, same positions', () => {
    const s = generateRun('frames')[3] as Scenario;
    const o = outcomeFor(s, 'ROTATE');
    expect(frameAt(s, 'outcome', 0.5, 'ROTATE', o)).toEqual(frameAt(s, 'outcome', 0.5, 'ROTATE', o));
    const f = frameAt(s, 'move', 1);
    expect(f.blue.filter((b) => b.visible)).toHaveLength(s.cues.attackers);
    const spotted = s.cues.spotted.A + s.cues.spotted.B + s.cues.spotted.mid;
    expect(f.red.filter((r) => r.visible)).toHaveLength(spotted);
  });

  it('ai caller is deterministic per rng', () => {
    const s = generateRun('ai')[0] as Scenario;
    expect(aiCall(s, createRng(7))).toEqual(aiCall(s, createRng(7)));
  });
});

describe('map geometry', () => {
  const groups: Array<[string, readonly Pt[]]> = [
    ['SPAWN_SLOTS', SPAWN_SLOTS],
    ['STAGING.A', STAGING.A],
    ['STAGING.B', STAGING.B],
    ['TAKE.A', TAKE.A],
    ['TAKE.B', TAKE.B],
    ['DEFEND.A', DEFEND.A],
    ['DEFEND.B', DEFEND.B],
    ['DEFEND.mid', DEFEND.mid],
    ['HIDE.A', HIDE.A],
    ['HIDE.B', HIDE.B],
  ];

  it('keeps every puck slot inside the arena with zero puck overlap at radius 29', () => {
    const minDiameter = 58;
    for (const [name, pts] of groups) {
      for (const pt of pts) {
        expect(pt.x, `${name} x`).toBeGreaterThanOrEqual(24 + 29);
        expect(pt.x, `${name} x`).toBeLessThanOrEqual(VIEW_W - 24 - 29);
        expect(pt.y, `${name} y`).toBeGreaterThanOrEqual(20 + 29);
        expect(pt.y, `${name} y`).toBeLessThanOrEqual(VIEW_H - 20 - 29);
      }
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i] as Pt;
          const b = pts[j] as Pt;
          expect(Math.hypot(a.x - b.x, a.y - b.y), `${name}[${i},${j}]`).toBeGreaterThanOrEqual(minDiameter);
        }
      }
    }
  });
});
