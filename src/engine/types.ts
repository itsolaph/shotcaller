export type Call = 'PEEK' | 'ROTATE' | 'SAVE' | 'FAKE';
export const CALLS: readonly Call[] = ['PEEK', 'ROTATE', 'SAVE', 'FAKE'];

export type Site = 'A' | 'B';
export type Economy = 'full buy' | 'light buy';

/** Everything the player can see on the board. Nothing the score depends on is hidden. */
export interface Cues {
  /** The site the team is currently pushing. */
  site: Site;
  /** Enemies spotted at each area. Sum is at most `defenders` (you cannot spot more than are alive). */
  spotted: { A: number; B: number; mid: number };
  attackers: number;
  defenders: number;
  /** Round clock, whole seconds left. */
  clock: number;
  smokes: number;
  flashes: number;
  /** Flavour only; no rule reads it. */
  economy: Economy;
}

export type Base = 0 | 50 | 100;

export interface Scenario {
  /** 0-based position in the run. */
  index: number;
  cues: Cues;
  best: Call;
  scores: Record<Call, Base>;
  /** Decision window in ms of game time. */
  windowMs: number;
  /** Seed for cosmetic placement only (puck jitter, which choke got smoked earlier). */
  visualSeed: number;
  /** Cosmetic: a teammate already smoked mid before the freeze. */
  midSmoked: boolean;
}

export interface Decision {
  scenario: Scenario;
  /** null = no call before the window closed. */
  call: Call | null;
  /** Game-time ms from freeze to the call (windowMs on a timeout). */
  elapsedMs: number;
  base: Base;
  points: number;
}
