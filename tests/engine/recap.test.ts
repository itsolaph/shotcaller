import { describe, expect, it } from 'vitest';
import { buildRecap } from '../../src/engine/recap';
import { generateRun, RUN_LENGTH } from '../../src/engine/generator';
import { decide } from '../../src/engine/scoring';
import type { Base, Call, Decision, Scenario } from '../../src/engine/types';

const cues: Scenario['cues'] = {
  site: 'A',
  spotted: { A: 2, B: 2, mid: 0 },
  attackers: 4,
  defenders: 4,
  clock: 40,
  smokes: 1,
  flashes: 1,
  economy: 'full buy',
};

function scenario(index: number, best: Call, wrong: Base = 0): Scenario {
  const scores: Record<Call, Base> = { PEEK: wrong, ROTATE: wrong, SAVE: wrong, FAKE: wrong };
  scores[best] = 100;
  return { index, cues, best, scores, windowMs: 3000, visualSeed: index, midSmoked: false };
}

/** Build decisions with an explicit call per round; null means no call. */
function run(calls: (Call | null)[], best: Call[] = []): { decisions: Decision[]; scenarios: Scenario[] } {
  const scenarios = calls.map((_, i) => scenario(i, best[i] ?? 'PEEK', 0));
  const decisions = scenarios.map((s, i) => decide(s, calls[i] ?? null, 0));
  return { decisions, scenarios };
}

describe('buildRecap', () => {
  it('marks every round 100 and flags no worst round when all are perfect', () => {
    const calls: Call[] = ['PEEK', 'ROTATE', 'SAVE', 'FAKE', 'PEEK', 'ROTATE', 'SAVE', 'FAKE', 'PEEK', 'ROTATE'];
    const { decisions } = run(calls, calls);
    const recap = buildRecap(decisions);
    expect(recap.map((r) => r.base)).toEqual(Array(RUN_LENGTH).fill(100));
    expect(recap.some((r) => r.worst)).toBe(false);
  });

  it('reports the call, best call and base points for mixed results', () => {
    const s0 = scenario(0, 'PEEK');
    const s1 = scenario(1, 'ROTATE');
    const s2 = scenario(2, 'SAVE');
    const decisions = [decide(s0, 'PEEK', 0), decide(s1, 'SAVE', 0), decide(s2, null, 0)];
    const recap = buildRecap(decisions);
    expect(recap).toEqual([
      { round: 1, call: 'PEEK', best: 'PEEK', base: 100, worst: false },
      { round: 2, call: 'SAVE', best: 'ROTATE', base: 0, worst: true },
      { round: 3, call: null, best: 'SAVE', base: 0, worst: false },
    ]);
  });

  it('keeps a defensible call at 50 and flags the lowest round', () => {
    const s0 = scenario(0, 'FAKE', 50);
    const s1 = scenario(1, 'FAKE', 50);
    const s2 = scenario(2, 'FAKE');
    const decisions = [decide(s0, 'ROTATE', 0), decide(s1, 'FAKE', 0), decide(s2, 'FAKE', 0)];
    const recap = buildRecap(decisions);
    expect(recap.map((r) => r.base)).toEqual([50, 100, 100]);
    expect(recap.map((r) => r.worst)).toEqual([true, false, false]);
  });

  it('gives the worst flag to the earliest round on a tie', () => {
    const { decisions } = run([null, 'PEEK', null, 'PEEK'], ['PEEK', 'PEEK', 'FAKE', 'PEEK']);
    const recap = buildRecap(decisions);
    expect(recap.map((r) => r.worst)).toEqual([true, false, false, false]);
  });

  it('returns one entry per round, numbered from 1', () => {
    const scenarios = generateRun('recap-length');
    const decisions = scenarios.map((s) => decide(s, s.best, 0));
    const recap = buildRecap(decisions);
    expect(recap).toHaveLength(RUN_LENGTH);
    expect(recap.map((r) => r.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(recap.filter((r) => r.worst)).toHaveLength(0);
  });
});
