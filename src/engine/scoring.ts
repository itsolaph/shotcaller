import type { Base, Call, Decision, Scenario } from './types';

export const SPEED_BONUS = 0.5;
export const MAX_PER_SCENARIO = 100 * (1 + SPEED_BONUS);

/** 1.5 for an instant call, falling linearly to 1.0 at the end of the window. */
export function speedFactor(elapsedMs: number, windowMs: number): number {
  const t = Math.min(1, Math.max(0, elapsedMs / windowMs));
  return 1 + SPEED_BONUS * (1 - t);
}

export function points(base: Base, elapsedMs: number, windowMs: number): number {
  return Math.round(base * speedFactor(elapsedMs, windowMs));
}

export function decide(scenario: Scenario, call: Call | null, elapsedMs: number): Decision {
  if (call === null) {
    return { scenario, call: null, elapsedMs: scenario.windowMs, base: 0, points: 0 };
  }
  const base = scenario.scores[call];
  return { scenario, call, elapsedMs, base, points: points(base, elapsedMs, scenario.windowMs) };
}

export interface RunSummary {
  total: number;
  /** Share of scenarios where the best call was made, 0..1. */
  accuracy: number;
  bestCount: number;
  callsMade: number;
  /** Mean ms over calls actually made; null when no call was made. */
  avgDecisionMs: number | null;
  /** Mean of elapsed / window over calls made (0 = instant, 1 = buzzer). */
  avgDecisionFraction: number | null;
}

export function summarize(decisions: readonly Decision[]): RunSummary {
  const made = decisions.filter((d) => d.call !== null);
  const bestCount = decisions.filter((d) => d.base === 100).length;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return {
    total: sum(decisions.map((d) => d.points)),
    accuracy: decisions.length ? bestCount / decisions.length : 0,
    bestCount,
    callsMade: made.length,
    avgDecisionMs: made.length ? sum(made.map((d) => d.elapsedMs)) / made.length : null,
    avgDecisionFraction: made.length
      ? sum(made.map((d) => d.elapsedMs / d.scenario.windowMs)) / made.length
      : null,
  };
}
