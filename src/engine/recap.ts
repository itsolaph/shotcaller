import type { Base, Call, Decision } from './types';

export interface RecapRound {
  /** 1-based round number. */
  round: number;
  /** The call made, or null when no call was made before the window closed. */
  call: Call | null;
  /** The best call for the round. */
  best: Call;
  /** Base points: 100 best, 50 defensible, 0 wrong or no call. */
  base: Base;
  /** True for the single round to review (lowest base, earliest on a tie). */
  worst: boolean;
}

/**
 * One entry per round, in run order. `worst` is set on at most one round:
 * the lowest base score (earliest wins a tie), or none when every round scored 100.
 */
export function buildRecap(decisions: readonly Decision[]): RecapRound[] {
  const rounds: RecapRound[] = decisions.map((d, i) => ({
    round: i + 1,
    call: d.call,
    best: d.scenario.best,
    base: d.base,
    worst: false,
  }));
  let worst: RecapRound | null = null;
  for (const r of rounds) {
    if (r.base < 100 && (worst === null || r.base < worst.base)) worst = r;
  }
  if (worst) worst.worst = true;
  return rounds;
}
