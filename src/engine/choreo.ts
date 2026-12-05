// Puck choreography as a pure function of (scenario, stage, progress).
// Nothing accumulates between frames, so attract mode can loop for hours
// without positions drifting.

import {
  DEFEND, ENTRANCE, HIDE, LANE, MID_SMOKE, SPAWN_SLOTS, STAGING, TAKE, along, rotateRoute, type Pt,
} from './map';
import type { Outcome } from './outcome';
import { otherSite } from './rules';
import type { Call, Scenario, Site } from './types';

export const SLOTS = 5;

export interface PuckState {
  visible: boolean;
  x: number;
  y: number;
  /** 0..1 appear (pop-in) progress. */
  shown: number;
  /** 0..1 knocked-off progress (0 = alive). */
  down: number;
}

export interface SmokeState {
  visible: boolean;
  x: number;
  y: number;
  r: number;
  /** 0..1 marker stroke progress. */
  draw: number;
}

export interface Frame {
  blue: PuckState[];
  red: PuckState[];
  /** 0..1 draw progress of the ink push arrow along the lane. */
  pushArrow: number;
  /** Mid smoke (cosmetic, before the freeze) + two fake smokes. */
  smokes: SmokeState[];
  /** Flash burst at the target entrance (PEEK), 0 = hidden. */
  flash: { x: number; y: number; draw: number };
}

export type Stage = 'move' | 'freeze' | 'outcome';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

const slot = (pts: Pt[], i: number): Pt => pts[i % pts.length] as Pt;

/** The red pucks for a scenario: which area each one stands in. */
export function redAreas(s: Scenario): (Site | 'mid')[] {
  const out: (Site | 'mid')[] = [];
  for (const area of ['A', 'B', 'mid'] as const) {
    for (let i = 0; i < s.cues.spotted[area]; i++) out.push(area);
  }
  return out;
}

function redHome(s: Scenario): Pt[] {
  const counters = { A: 0, B: 0, mid: 0 };
  return redAreas(s).map((area) => slot(DEFEND[area], counters[area]++));
}

function bluePath(s: Scenario, i: number): Pt[] {
  return [slot(SPAWN_SLOTS, i), ...LANE[s.cues.site].slice(1), slot(STAGING[s.cues.site], i)];
}

function outcomePath(s: Scenario, call: Call | null, i: number): Pt[] {
  const site = s.cues.site;
  const other = otherSite(site);
  const from = slot(STAGING[site], i);
  switch (call) {
    case 'PEEK':
      return [from, ENTRANCE[site], slot(TAKE[site], i)];
    case 'ROTATE':
      return [from, ...rotateRoute(site), ENTRANCE[other], slot(TAKE[other], i)];
    case 'FAKE':
      return i === 0
        ? [from, ENTRANCE[site]]
        : [from, ...rotateRoute(site), ENTRANCE[other], slot(TAKE[other], i)];
    case 'SAVE':
      return [from, slot(HIDE[site], i)];
    default:
      return [from];
  }
}

const hiddenSmoke = (): SmokeState => ({ visible: false, x: 0, y: 0, r: 0, draw: 0 });

export function frameAt(
  s: Scenario,
  stage: Stage,
  t: number,
  call: Call | null = null,
  outcome: Outcome | null = null,
): Frame {
  const c = s.cues;
  const move = stage === 'move' ? clamp01(t) : 1;
  const out = stage === 'outcome' ? clamp01(t) : 0;

  // Blue pucks: walk the lane during the move, then follow the call's route.
  const blue: PuckState[] = [];
  const lostFrom = c.attackers - (outcome?.blueLost ?? 0);
  for (let i = 0; i < SLOTS; i++) {
    if (i >= c.attackers) {
      blue.push({ visible: false, x: 0, y: 0, shown: 0, down: 0 });
      continue;
    }
    const mt = ease(clamp01((move - i * 0.05) / 0.78));
    let pos = along(bluePath(s, i), mt);
    if (stage === 'outcome') pos = along(outcomePath(s, call, i), ease(clamp01(out / 0.8)));
    let down = 0;
    if (stage === 'outcome' && outcome && i >= lostFrom) {
      const k = i - lostFrom;
      down = clamp01((out - 0.5 - k * 0.07) / 0.15);
    }
    blue.push({ visible: true, x: pos.x, y: pos.y, shown: 1, down });
  }

  // Red pucks: pop in as they are spotted during the move.
  const homes = redHome(s);
  const areas = redAreas(s);
  const red: PuckState[] = [];
  const centroid = blue.filter((b) => b.visible).reduce(
    (acc, b, _, arr) => ({ x: acc.x + b.x / arr.length, y: acc.y + b.y / arr.length }),
    { x: 0, y: 0 },
  );
  let killedAtTarget = 0;
  for (let i = 0; i < SLOTS; i++) {
    const home = homes[i];
    const area = areas[i];
    if (!home || !area) {
      red.push({ visible: false, x: 0, y: 0, shown: 0, down: 0 });
      continue;
    }
    const appearAt = 0.22 + (i / Math.max(1, homes.length)) * 0.6;
    const shown = stage === 'move' ? clamp01((move - appearAt) / 0.08) : 1;
    let pos = home;
    let down = 0;
    if (stage === 'outcome' && outcome) {
      if (outcome.kind === 'frozen') {
        pos = lerp(home, centroid, ease(clamp01(out / 0.7)) * 0.55);
      } else if (outcome.target === area && killedAtTarget < outcome.redLost) {
        const k = killedAtTarget++;
        down = clamp01((out - 0.4 - k * 0.08) / 0.15);
      }
    }
    red.push({ visible: true, x: pos.x, y: pos.y, shown, down });
  }

  // Smokes: a teammate's earlier mid smoke, plus the fake's smokes on the current site.
  const smokes: SmokeState[] = [hiddenSmoke(), hiddenSmoke(), hiddenSmoke()];
  if (s.midSmoked) {
    smokes[0] = { visible: true, ...MID_SMOKE, r: 62, draw: stage === 'move' ? clamp01((move - 0.35) / 0.25) : 1 };
  }
  // Only smokes the team actually holds get thrown (the tray shows how many).
  if (stage === 'outcome' && call === 'FAKE' && c.smokes >= 1) {
    const e = ENTRANCE[c.site];
    smokes[1] = { visible: true, x: e.x - 10, y: e.y - 40, r: 70, draw: clamp01(out / 0.35) };
    if (c.smokes >= 2) {
      const tk = slot(TAKE[c.site], 1);
      smokes[2] = { visible: true, x: tk.x, y: tk.y + 20, r: 64, draw: clamp01((out - 0.2) / 0.35) };
    }
  }

  // Flash: a PEEK spends a flash at the entrance of the site being peeked.
  const flashAt = ENTRANCE[c.site];
  const flash = {
    x: flashAt.x,
    y: flashAt.y - 30,
    draw: stage === 'outcome' && call === 'PEEK' && c.flashes > 0 ? clamp01(out / 0.25) : 0,
  };

  return {
    blue,
    red,
    pushArrow: stage === 'move' ? ease(clamp01(move / 0.7)) : 1,
    smokes,
    flash,
  };
}
