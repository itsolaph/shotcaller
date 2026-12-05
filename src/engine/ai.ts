// The attract-mode caller. It plays a believable fan: usually right, sometimes not,
// at a human-ish speed. Deterministic for a given rng.

import type { Rng } from './prng';
import { CALLS, type Call, type Scenario } from './types';

export interface AiCall {
  call: Call;
  /** When to call, as a fraction of the decision window. */
  atFraction: number;
}

export function aiCall(s: Scenario, rng: Rng): AiCall {
  const right = rng.chance(0.75);
  const call = right ? s.best : rng.pick(CALLS.filter((c) => c !== s.best));
  return { call, atFraction: 0.25 + rng.next() * 0.45 };
}
