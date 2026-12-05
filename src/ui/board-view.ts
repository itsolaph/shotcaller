// The tactics board, drawn once as SVG and then only updated in place.
// A fixed pool of pucks and ink paths is reused for every scenario, so the
// DOM never grows no matter how long attract mode runs.

import { SLOTS, type Frame } from '../engine/choreo';
import {
  BLOCKS, GLYPHS, LABELS, LANE, SITE_ZONE, VIEW_H, VIEW_W, toPath, type Pt,
} from '../engine/map';
import { createRng } from '../engine/prng';
import type { Scenario, Site } from '../engine/types';

const NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent?.appendChild(node);
  return node;
}

interface PuckNode {
  g: SVGGElement;
  x: SVGPathElement;
  key: string;
}

const PUCK_R = 27;

/** Draw progress for a path with pathLength="1". */
function setDraw(path: SVGElement, progress: number): void {
  const v = (1 - Math.min(1, Math.max(0, progress))).toFixed(3);
  if (path.getAttribute('stroke-dashoffset') !== v) path.setAttribute('stroke-dashoffset', v);
}

function glyph(parent: SVGGElement, letters: string, x: number, y: number, size: number): void {
  const g = el('g', { class: 'm-glyph', transform: `translate(${x} ${y}) scale(${size / 100})` }, parent);
  g.setAttribute('stroke-width', String(Math.round(1000 / size)));
  [...letters].forEach((ch, i) => {
    const d = GLYPHS[ch as keyof typeof GLYPHS];
    if (d) el('path', { d, transform: `translate(${i * 92} 0)` }, g);
  });
}

/** A loose, hand-drawn loop around a point, slightly overshooting its start. */
function loopPath(cx: number, cy: number, rx: number, ry: number, seed: number): string {
  const rng = createRng(seed);
  const pts: Pt[] = [];
  const turns = 1.12;
  const n = 36;
  const start = -2.2 + rng.next() * 0.4;
  for (let i = 0; i <= n; i++) {
    const a = start + (i / n) * Math.PI * 2 * turns;
    const wob = 1 + (rng.next() - 0.5) * 0.05 + (i / n) * 0.06;
    pts.push({ x: cx + Math.cos(a) * rx * wob, y: cy + Math.sin(a) * ry * wob });
  }
  return toPath(pts);
}

export class BoardView {
  readonly svg: SVGSVGElement;
  private blue: PuckNode[] = [];
  private red: PuckNode[] = [];
  private ring: SVGPathElement;
  private arrow: SVGPathElement;
  private arrowHead: SVGPathElement;
  private smokes: SVGCircleElement[] = [];
  private flash: SVGPathElement;
  private scenarioKey = '';
  /** Pucks are drawn larger on a phone, where the whole map is only ~370px wide. */
  private puckScale = 1;

  setPuckScale(k: number): void {
    this.puckScale = k;
    for (const n of [...this.blue, ...this.red]) if (n.key !== 'off') n.key = '';
  }

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    svg.setAttribute('viewBox', `0 0 ${VIEW_W} ${VIEW_H}`);

    const map = el('g', { class: 'layer-map' }, svg);
    el('rect', { x: 24, y: 20, width: VIEW_W - 48, height: VIEW_H - 40, rx: 6, class: 'm-outline' }, map);
    el('path', { d: 'M600 632 H1000 V736 H600 Z', class: 'm-spawn' }, map);
    for (const site of ['A', 'B'] as const) {
      el('path', { d: `${toPath(SITE_ZONE[site])} Z`, class: 'm-zone' }, map);
    }
    for (const block of BLOCKS) el('path', { d: `${toPath(block)} Z`, class: 'm-block' }, map);
    const labels = el('g', {}, map);
    glyph(labels, 'A', LABELS.A.x, LABELS.A.y, LABELS.A.size);
    glyph(labels, 'B', LABELS.B.x, LABELS.B.y, LABELS.B.size);
    glyph(labels, 'MID', LABELS.MID.x, LABELS.MID.y, LABELS.MID.size);

    const ink = el('g', { class: 'layer-ink' }, svg);
    this.ring = el('path', { class: 'm-ring', pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1 }, ink);
    this.arrow = el('path', { class: 'm-arrow', pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1 }, ink);
    this.arrowHead = el('path', { class: 'm-arrowhead', opacity: 0 }, ink);
    for (let i = 0; i < 3; i++) {
      this.smokes.push(
        el('circle', { class: 'm-smoke', pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1, r: 0, opacity: 0 }, ink),
      );
    }
    const rays: string[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      rays.push(`M${(Math.cos(a) * 16).toFixed(1)} ${(Math.sin(a) * 16).toFixed(1)} L${(Math.cos(a) * 40).toFixed(1)} ${(Math.sin(a) * 40).toFixed(1)}`);
    }
    this.flash = el('path', { class: 'm-flash', d: rays.join(' '), pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1, opacity: 0 }, ink);

    const pucks = el('g', { class: 'layer-pucks' }, svg);
    for (let i = 0; i < SLOTS; i++) this.red.push(this.makePuck(pucks, 'red'));
    for (let i = 0; i < SLOTS; i++) this.blue.push(this.makePuck(pucks, 'blue'));
    this.clear();
  }

  private makePuck(parent: SVGGElement, team: 'blue' | 'red'): PuckNode {
    const g = el('g', { class: `puck puck-${team}`, opacity: 0 }, parent);
    el('circle', { cx: 3, cy: 3, r: PUCK_R, class: 'p-shadow' }, g);
    el('circle', { r: PUCK_R, class: `p-body-${team}` }, g);
    el('circle', { r: PUCK_R - 1, class: 'p-edge' }, g);
    el('path', { d: `M${-PUCK_R + 7} -6 A ${PUCK_R - 7} ${PUCK_R - 7} 0 0 1 6 ${-PUCK_R + 7}`, class: 'p-rim' }, g);
    const x = el('path', {
      d: 'M-17 -17 L17 17 M17 -17 L-17 17',
      class: 'p-x',
      pathLength: 1,
      'stroke-dasharray': 1,
      'stroke-dashoffset': 1,
    }, g);
    return { g, x, key: '' };
  }

  /** Per-scenario ink: the loop round the pushed site and the push arrow. */
  setScenario(s: Scenario, key: string): void {
    if (key === this.scenarioKey) return;
    this.scenarioKey = key;
    const site: Site = s.cues.site;
    const label = LABELS[site];
    this.ring.setAttribute('d', loopPath(label.x + 48, label.y + 50, 82, 74, s.visualSeed));
    const lane = LANE[site];
    const pts = lane.slice(0, -1).concat([lane[lane.length - 1] as Pt]);
    // Stop the arrow short of the staging point so it does not sit under the pucks.
    const end = pts[pts.length - 1] as Pt;
    const prev = pts[pts.length - 2] as Pt;
    const dx = end.x - prev.x;
    const dy = end.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const tip = { x: end.x - ux * 12, y: end.y - uy * 12 };
    const start = pts[0] as Pt;
    const shifted = [{ x: start.x, y: start.y - 20 }, ...pts.slice(1, -1), tip];
    this.arrow.setAttribute('d', toPath(shifted));
    const wing = 30;
    const left = { x: tip.x - ux * wing - uy * wing * 0.7, y: tip.y - uy * wing + ux * wing * 0.7 };
    const right = { x: tip.x - ux * wing + uy * wing * 0.7, y: tip.y - uy * wing - ux * wing * 0.7 };
    this.arrowHead.setAttribute('d', `M${left.x.toFixed(1)} ${left.y.toFixed(1)} L${tip.x.toFixed(1)} ${tip.y.toFixed(1)} L${right.x.toFixed(1)} ${right.y.toFixed(1)}`);
  }

  apply(f: Frame, ringDraw: number): void {
    setDraw(this.ring, ringDraw);
    setDraw(this.arrow, f.pushArrow);
    this.arrowHead.setAttribute('opacity', f.pushArrow >= 0.98 ? '1' : '0');
    f.smokes.forEach((sm, i) => {
      const c = this.smokes[i];
      if (!c) return;
      if (!sm.visible) {
        if (c.getAttribute('opacity') !== '0') c.setAttribute('opacity', '0');
        return;
      }
      c.setAttribute('opacity', '1');
      c.setAttribute('cx', String(sm.x));
      c.setAttribute('cy', String(sm.y));
      c.setAttribute('r', String(sm.r));
      setDraw(c, sm.draw);
    });
    this.flash.setAttribute('opacity', f.flash.draw > 0 ? '1' : '0');
    this.flash.setAttribute('transform', `translate(${f.flash.x} ${f.flash.y})`);
    setDraw(this.flash, f.flash.draw);
    this.applyPucks(this.blue, f.blue);
    this.applyPucks(this.red, f.red);
  }

  private applyPucks(nodes: PuckNode[], states: Frame['blue']): void {
    nodes.forEach((n, i) => {
      const s = states[i];
      if (!s || !s.visible || s.shown <= 0) {
        if (n.key !== 'off') {
          n.g.setAttribute('opacity', '0');
          n.key = 'off';
        }
        return;
      }
      const pop = (s.shown < 1 ? 0.6 + 0.4 * s.shown : 1) * this.puckScale;
      const key = `${s.x.toFixed(1)},${s.y.toFixed(1)},${pop.toFixed(2)},${s.down.toFixed(2)}`;
      if (key === n.key) return;
      n.key = key;
      n.g.setAttribute('transform', `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) scale(${pop.toFixed(3)})`);
      n.g.setAttribute('opacity', (Math.min(1, s.shown * 1.4) * (1 - 0.5 * s.down)).toFixed(3));
      setDraw(n.x, s.down * 1.4);
    });
  }

  /** Empty board: no pucks, no ink. */
  clear(): void {
    this.scenarioKey = '';
    setDraw(this.ring, 0);
    setDraw(this.arrow, 0);
    this.arrowHead.setAttribute('opacity', '0');
    for (const c of this.smokes) c.setAttribute('opacity', '0');
    this.flash.setAttribute('opacity', '0');
    for (const n of [...this.blue, ...this.red]) {
      n.g.setAttribute('opacity', '0');
      n.key = 'off';
    }
  }

  /** Map point -> percentage position inside the map box. */
  static pct(pt: Pt): { left: string; top: string } {
    return { left: `${(pt.x / VIEW_W) * 100}%`, top: `${(pt.y / VIEW_H) * 100}%` };
  }
}
