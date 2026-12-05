// URL flags. `?seed=` overrides the daily seed; `?fast=` speeds up game time for tests.

export interface Config {
  /** Explicit seed, or null to use the local date. */
  seed: string | null;
  /** Game-time multiplier. 1 = real time. `?fast=1` means test speed (10x); `?fast=N` (N >= 2) means N x. */
  timeScale: number;
  /** Expose a read-only debug snapshot on window for e2e tests. */
  debug: boolean;
}

export function readConfig(search: string = location.search): Config {
  const q = new URLSearchParams(search);
  const seed = q.get('seed');
  const fastRaw = q.get('fast');
  let timeScale = 1;
  if (fastRaw !== null) {
    const n = Number(fastRaw);
    timeScale = n === 1 || !Number.isFinite(n) || n <= 0 ? 10 : Math.min(n, 60);
  }
  return {
    seed: seed && seed.trim() ? seed.trim().slice(0, 64) : null,
    timeScale,
    debug: fastRaw !== null || q.has('debug'),
  };
}
