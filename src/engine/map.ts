// "Harbor Nine": an original, abstract map for the board. Coordinates are in the
// board's SVG viewBox (1600 x 760). Attackers start at the bottom, site A is
// top-left, site B is top-right, mid runs up the centre.

import type { Site } from './types';

export interface Pt {
  x: number;
  y: number;
}

export const VIEW_W = 1600;
export const VIEW_H = 760;

const p = (x: number, y: number): Pt => ({ x, y });
const mirror = (pt: Pt): Pt => ({ x: VIEW_W - pt.x, y: pt.y });

/** Blocked shapes (walls, containers), as closed polygons. */
export const BLOCKS: Pt[][] = [
  // West warehouse between A main and mid
  [p(372, 388), p(652, 380), p(660, 600), p(380, 606)],
  // East warehouse between mid and B main
  [p(948, 380), p(1228, 388), p(1220, 606), p(940, 600)],
  // Harbour office between the sites
  [p(594, 40), p(1006, 40), p(1012, 214), p(588, 220)],
  // Crates on A site and B site
  [p(298, 168), p(362, 166), p(364, 226), p(300, 228)],
  [p(1226, 196), p(1300, 194), p(1302, 252), p(1228, 254)],
  // Bottom corners (quay walls)
  [p(40, 680), p(330, 690), p(330, 730), p(40, 730)],
  [p(1270, 690), p(1560, 680), p(1560, 730), p(1270, 730)],
  // Mid pillars
  [p(560, 250), p(612, 250), p(612, 312), p(560, 312)],
  [p(988, 250), p(1040, 250), p(1040, 312), p(988, 312)],
];

/** Site zones (drawn as dashed marker outlines). */
export const SITE_ZONE: Record<Site, Pt[]> = {
  A: [p(96, 64), p(540, 60), p(548, 336), p(100, 342)],
  B: [p(1060, 60), p(1504, 64), p(1500, 342), p(1052, 336)],
};

/** Where the big hand-drawn letters sit (top-left corner of a 100-unit glyph box). */
export const LABELS = {
  A: { x: 120, y: 84, size: 96 },
  B: { x: 1384, y: 84, size: 96 },
  MID: { x: 712, y: 470, size: 56 },
};

export const SPAWN_SLOTS: Pt[] = [p(800, 690), p(740, 700), p(860, 700), p(690, 660), p(910, 660)];

const LANE_A: Pt[] = [p(800, 670), p(560, 652), p(310, 624), p(248, 500)];
export const LANE: Record<Site, Pt[]> = { A: LANE_A, B: LANE_A.map(mirror) };

const STAGING_A: Pt[] = [p(250, 420), p(196, 466), p(300, 470), p(214, 530), p(296, 540)];
export const STAGING: Record<Site, Pt[]> = { A: STAGING_A, B: STAGING_A.map(mirror) };

const ENTRANCE_A = p(260, 352);
export const ENTRANCE: Record<Site, Pt> = { A: ENTRANCE_A, B: mirror(ENTRANCE_A) };

// Kept clear of the big "A" glyph (x 120-216, y 84-180) and the crate.
const TAKE_A: Pt[] = [p(250, 250), p(430, 150), p(340, 290), p(460, 262), p(180, 290)];
export const TAKE: Record<Site, Pt[]> = { A: TAKE_A, B: TAKE_A.map(mirror) };

const DEFEND_A: Pt[] = [p(282, 108), p(470, 110), p(404, 284), p(172, 270), p(500, 206)];
export const DEFEND: Record<Site | 'mid', Pt[]> = {
  A: DEFEND_A,
  B: DEFEND_A.map(mirror),
  mid: [p(800, 300), p(744, 252), p(856, 252), p(800, 392), p(800, 470)],
};

/** Back route used for a rotate: out of the lane, along the quay, up the other lane. */
export function rotateRoute(from: Site): Pt[] {
  const to: Site = from === 'A' ? 'B' : 'A';
  const back = [...LANE[from]].reverse().slice(0, 3); // staging-side to spawn-side
  return [...back, p(800, 650), ...LANE[to].slice(1)];
}

const HIDE_A: Pt[] = [p(120, 640), p(176, 610), p(232, 650), p(150, 560), p(370, 650)];
export const HIDE: Record<Site, Pt[]> = { A: HIDE_A, B: HIDE_A.map(mirror) };

export const MID_SMOKE: Pt = p(800, 330);

// Hand-drawn glyphs in a 100 x 100 box, stroked with a round marker tip.
export const GLYPHS: Record<'A' | 'B' | 'M' | 'I' | 'D', string> = {
  A: 'M8 96 C 22 62, 36 30, 49 4 C 62 34, 76 66, 92 97 M 24 64 C 42 61, 60 62, 78 65',
  B: 'M14 6 C 14 36, 15 66, 13 96 M 14 6 C 52 2, 74 14, 66 36 C 60 48, 40 50, 16 49 C 58 46, 86 58, 80 80 C 74 98, 42 98, 13 95',
  M: 'M10 95 C 12 62, 11 32, 13 6 C 28 36, 40 58, 50 72 C 60 54, 74 30, 88 5 C 89 36, 90 66, 91 96',
  I: 'M50 6 C 50 38, 51 66, 49 95',
  D: 'M14 6 C 14 38, 15 66, 13 95 M 14 6 C 66 2, 90 30, 88 52 C 86 80, 60 98, 13 95',
};

// ---- geometry helpers ------------------------------------------------------

export function polyLength(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Pt;
    const b = pts[i] as Pt;
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

/** Point at fraction t (0..1) of a polyline's length. */
export function along(pts: readonly Pt[], t: number): Pt {
  const first = pts[0];
  if (!first) return p(0, 0);
  if (pts.length === 1 || t <= 0) return first;
  const total = polyLength(pts);
  let target = Math.min(1, t) * total;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Pt;
    const b = pts[i] as Pt;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= seg || i === pts.length - 1) {
      const k = seg === 0 ? 1 : Math.min(1, target / seg);
      return p(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
    }
    target -= seg;
  }
  return pts[pts.length - 1] as Pt;
}

export function toPath(pts: readonly Pt[]): string {
  return pts.map((pt, i) => `${i ? 'L' : 'M'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
}
