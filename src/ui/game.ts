// The game director: one rAF loop, one scaled game clock, one state machine.
// Nothing advances on CSS animation events, so ?fast=N and reduced motion
// cannot desync it, and a hidden tab cannot jump phases (dt is clamped).

import { aiCall, type AiCall } from '../engine/ai';
import { frameAt } from '../engine/choreo';
import { generateRun } from '../engine/generator';
import { cycleLetter, LETTERS, safeInitials } from '../engine/initials';
import { coachNote } from '../engine/notes';
import { outcomeFor, type Outcome } from '../engine/outcome';
import { createRng, localDay, type Rng } from '../engine/prng';
import { profileFor } from '../engine/profile';
import { buildRecap, type RecapRound } from '../engine/recap';
import { decide, summarize } from '../engine/scoring';
import {
  COUNTDOWN_MS, HEARTBEAT_MS, MOVE_MS, NOTE_HOLD_MS, NOTE_START_MS, NOTE_WRITE_MS, OUTCOME_MS,
  RESULT_DELAY_MS, RESULT_IDLE_MS, RESULT_INPUT_GUARD_MS, SAVED_MS,
} from '../engine/timeline';
import { CALLS, type Call, type Decision, type Scenario } from '../engine/types';
import type { Config } from '../config';
import type { Sound } from '../audio';
import { addEntry, bestEver, rankOf, todayTop } from '../store';
import { BoardView } from './board-view';
import { Tray } from './tray';

export type Phase = 'attract' | 'countdown' | 'move' | 'freeze' | 'outcome' | 'result' | 'saved';
type Mode = 'attract' | 'play' | 'result';
type Stage = 'move' | 'freeze' | 'outcome';

interface Session {
  kind: 'demo' | 'live';
  key: string;
  scenarios: Scenario[];
  index: number;
  stage: Stage;
  t: number;
  call: Call | null;
  outcome: Outcome | null;
  note: string;
  decisions: Decision[];
  ai: AiCall | null;
  rng: Rng;
  beats: number;
  squeaked: boolean;
  stung: boolean;
  done: boolean;
}

const OUTCOME_TOTAL = Math.max(OUTCOME_MS, NOTE_START_MS + NOTE_WRITE_MS) + NOTE_HOLD_MS;
const DEMO_GAP_MS = 1400;
const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const fmtScore = (n: number) => n.toLocaleString('en-US');

function $(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node;
}

export class Game {
  private view: BoardView;
  private tray: Tray;
  private phase: Phase = 'attract';
  private mode: Mode = 'attract';
  private phaseT = 0;
  private live: Session | null = null;
  private demo: Session;
  private demoCount = 0;
  private demoGap = 0;
  private liveDoneT = -1;
  private countdownShown = -1;
  private paused = false;
  private lastNow = 0;
  private reduced: MediaQueryList;
  private letters = ['A', 'A', 'A'];
  private slot = 0;
  private idleT = 0;
  private guardT = 0;
  private lastSummary: ReturnType<typeof summarize> | null = null;
  private lastArchetype = '';
  private cueKey = '';
  private text = new Map<HTMLElement, string>();
  private els = {
    body: document.body,
    surface: $('surface'),
    board: document.querySelector('.board') as HTMLElement,
    mapWrap: $('map-wrap'),
    stamp: $('stamp'),
    countdown: $('countdown'),
    note: $('note'),
    noteText: $('note-text'),
    push: $('cue-push'),
    clock: $('cue-clock'),
    att: $('cue-att'),
    def: $('cue-def'),
    econ: $('cue-econ'),
    score: $('score'),
    delta: $('score-delta'),
    roundOf: $('round-of'),
    smokeChips: [...$('smoke-chips').children] as HTMLElement[],
    flashChips: [...$('flash-chips').children] as HTMLElement[],
    smokeLabel: $('smoke-label'),
    flashLabel: $('flash-label'),
    bestToday: $('best-today'),
    result: $('result'),
    rScore: $('r-score'),
    rAcc: $('r-acc'),
    rAvg: $('r-avg'),
    rArch: $('r-arch'),
    rStat: $('r-stat'),
    rBlurb: $('r-blurb'),
    rRecap: $('r-recap'),
    rRecapNote: $('r-recap-note'),
    letterBtns: [...document.querySelectorAll<HTMLButtonElement>('.letter')],
    savedLine: $('saved-line'),
  };

  constructor(
    private cfg: Config,
    private sound: Sound,
  ) {
    this.view = new BoardView(document.getElementById('map') as unknown as SVGSVGElement);
    this.tray = new Tray(document);
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const phone = window.matchMedia('(max-width: 700px)');
    const applyPhone = () => this.view.setPuckScale(phone.matches ? 1.35 : 1);
    applyPhone();
    phone.addEventListener('change', applyPhone);
    this.demo = this.newDemo();
    this.toAttract();
  }

  start(): void {
    this.lastNow = performance.now();
    requestAnimationFrame(this.frame);
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  // ---- loop ---------------------------------------------------------------

  private frame = (now: number): void => {
    const raw = Math.min(100, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    if (!this.paused) {
      this.update(raw * this.cfg.timeScale);
      this.render();
    }
    requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    this.phaseT += dt;
    switch (this.phase) {
      case 'attract':
        if (this.demo.done) {
          this.demoGap += dt;
          if (this.demoGap >= DEMO_GAP_MS) {
            this.demoCount = (this.demoCount + 1) % 10000;
            this.demo = this.newDemo();
            this.demoGap = 0;
          }
        } else {
          this.step(this.demo, dt);
        }
        break;
      case 'countdown': {
        const n = 3 - Math.floor(this.phaseT / 1000);
        if (n !== this.countdownShown && n > 0) {
          this.countdownShown = n;
          this.setText(this.els.countdown, String(n));
          this.sound.tick();
        }
        if (this.phaseT >= COUNTDOWN_MS) this.beginLive();
        break;
      }
      case 'move':
      case 'freeze':
      case 'outcome': {
        const s = this.live;
        if (!s) break;
        if (!s.done) {
          this.step(s, dt);
          if (!s.done) this.setPhase(s.stage);
        } else {
          this.liveDoneT += dt;
          if (this.liveDoneT >= RESULT_DELAY_MS) this.showResult();
        }
        break;
      }
      case 'result':
        this.idleT += dt;
        this.guardT = Math.max(0, this.guardT - dt);
        if (this.idleT >= RESULT_IDLE_MS) this.toAttract();
        break;
      case 'saved':
        if (this.phaseT >= SAVED_MS) this.toAttract();
        break;
    }
  }

  /** Advance a session (demo or live) by dt of game time. */
  private step(s: Session, dt: number): void {
    s.t += dt;
    const sc = s.scenarios[s.index];
    if (!sc) {
      s.done = true;
      return;
    }
    if (s.stage === 'move' && s.t >= MOVE_MS) {
      s.stage = 'freeze';
      // The demo keeps the overflow so fast-forwarded attract time stays exact;
      // a live freeze always starts at zero so the player gets the full window.
      s.t = s.kind === 'demo' ? s.t - MOVE_MS : 0;
      s.beats = 0;
      if (s.kind === 'demo') s.ai = aiCall(sc, s.rng);
    }
    if (s.stage === 'freeze') {
      if (s.kind === 'live' && s.t >= s.beats * HEARTBEAT_MS) {
        s.beats++;
        this.sound.heartbeat();
        this.thump();
      }
      const at = s.kind === 'demo' && s.ai ? s.ai.atFraction * sc.windowMs : sc.windowMs;
      if (s.t >= at) {
        const carry = s.t - at;
        this.commit(s, s.kind === 'demo' && s.ai ? s.ai.call : null, at);
        if (s.kind === 'demo') s.t = carry;
      }
      return;
    }
    if (s.stage === 'outcome') {
      if (s.kind === 'live') {
        if (!s.stung && s.t >= 250) {
          s.stung = true;
          const d = s.decisions[s.decisions.length - 1];
          this.sound.sting(d && d.base === 100 ? 'best' : d && d.base === 50 ? 'ok' : 'wrong');
        }
        if (!s.squeaked && s.t >= NOTE_START_MS) {
          s.squeaked = true;
          this.sound.squeak(3);
        }
      }
      if (s.t >= OUTCOME_TOTAL) {
        const carry = s.t - OUTCOME_TOTAL;
        this.nextScenario(s);
        s.t = carry;
      }
    }
  }

  private commit(s: Session, call: Call | null, elapsedMs: number): void {
    const sc = s.scenarios[s.index];
    if (!sc || s.stage !== 'freeze') return;
    const decision = decide(sc, call, Math.min(elapsedMs, sc.windowMs));
    s.decisions.push(decision);
    s.call = call;
    s.outcome = outcomeFor(sc, call);
    s.note = coachNote(sc, call);
    s.stage = 'outcome';
    s.t = 0;
    s.squeaked = false;
    s.stung = false;
    const i = call ? CALLS.indexOf(call) : null;
    this.tray.choose(i);
    this.slam(call, sc);
    if (s.kind === 'live') {
      if (call) this.sound.clack();
      const total = s.decisions.reduce((a, d) => a + d.points, 0);
      this.setText(this.els.score, fmtScore(total));
      this.setText(this.els.delta, `+${decision.points}`);
      this.els.delta.classList.toggle('is-zero', decision.points === 0);
      this.els.delta.classList.add('is-on');
    }
  }

  private nextScenario(s: Session): void {
    s.index++;
    s.stage = 'move';
    s.t = 0;
    s.call = null;
    s.outcome = null;
    s.note = '';
    s.ai = null;
    this.tray.resetTiles();
    this.hideStamp();
    this.els.delta.classList.remove('is-on');
    if (s.index >= s.scenarios.length) {
      s.done = true;
      if (s.kind === 'demo') this.view.clear();
    }
  }

  // ---- phases -------------------------------------------------------------

  private setPhase(p: Phase): void {
    this.phase = p;
    if (this.els.body.dataset.phase !== p) this.els.body.dataset.phase = p;
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.els.body.dataset.mode = m;
  }

  private newDemo(): Session {
    // A separate seed stream from the daily run, so the demo never shows today's answers.
    const key = `attract-${this.demoCount}`;
    return this.newSession('demo', key, generateRun(key), createRng(`${key}-caller`));
  }

  private newSession(kind: 'demo' | 'live', key: string, scenarios: Scenario[], rng: Rng): Session {
    return {
      kind, key, scenarios, index: 0, stage: 'move', t: 0, call: null, outcome: null, note: '',
      decisions: [], ai: null, rng, beats: 0, squeaked: false, stung: false, done: false,
    };
  }

  /** Full reset to the idle loop. Every piece of run state is dropped here. */
  toAttract(): void {
    this.sound.stopAll();
    this.live = null;
    this.liveDoneT = -1;
    this.lastSummary = null;
    this.lastArchetype = '';
    this.letters = ['A', 'A', 'A'];
    this.slot = 0;
    this.idleT = 0;
    this.guardT = 0;
    this.cueKey = '';
    this.demoCount = (this.demoCount + 1) % 10000;
    this.demo = this.newDemo();
    this.demoGap = 0;
    this.view.clear();
    this.tray.resetTiles();
    this.tray.useCallWords();
    this.tray.setClock(1, 'rest', false);
    this.hideStamp();
    this.els.result.hidden = true;
    this.setText(this.els.countdown, '');
    this.setText(this.els.savedLine, '');
    this.setText(this.els.score, '0');
    this.els.delta.classList.remove('is-on');
    this.setMode('attract');
    this.setPhase('attract');
    this.phaseT = 0;
    this.refreshBestToday();
  }

  private startCountdown(): void {
    this.sound.stopAll();
    this.setMode('play');
    this.setPhase('countdown');
    this.phaseT = 0;
    this.countdownShown = -1;
    this.view.clear();
    this.tray.resetTiles();
    this.tray.setClock(1, 'rest', false);
    this.hideStamp();
    this.cueKey = '';
    this.setText(this.els.score, '0');
    this.setText(this.els.roundOf, 'Call 1 of 10');
    this.els.delta.classList.remove('is-on');
  }

  private beginLive(): void {
    const seed = this.cfg.seed ?? localDay();
    this.live = this.newSession('live', `live-${seed}`, generateRun(seed), createRng(`${seed}-live`));
    this.liveDoneT = 0;
    this.setText(this.els.countdown, '');
    this.setPhase('move');
  }

  private showResult(): void {
    const s = this.live;
    if (!s) return;
    const summary = summarize(s.decisions);
    const profile = profileFor(s.decisions);
    this.lastSummary = summary;
    this.lastArchetype = profile.archetype;
    this.setText(this.els.rScore, fmtScore(summary.total));
    this.setText(this.els.rAcc, `${Math.round(summary.accuracy * 100)}%`);
    this.setText(this.els.rAvg, summary.avgDecisionMs === null ? 'No calls' : `${(summary.avgDecisionMs / 1000).toFixed(2)} s`);
    this.setText(this.els.rArch, profile.archetype);
    this.setText(this.els.rStat, profile.stat);
    this.setText(this.els.rBlurb, profile.blurb);
    this.renderRecap(buildRecap(s.decisions));
    this.setText(this.els.savedLine, '');
    this.letters = ['A', 'A', 'A'];
    this.slot = 0;
    this.renderLetters();
    this.els.result.hidden = false;
    this.setNote('', 1, false);
    this.tray.resetTiles();
    this.tray.useInitialsWords();
    this.tray.setClock(1, 'rest', false);
    this.hideStamp();
    this.setMode('result');
    this.setPhase('result');
    this.phaseT = 0;
    this.idleT = 0;
    this.guardT = RESULT_INPUT_GUARD_MS;
    this.sound.result();
  }

  private renderRecap(rounds: RecapRound[]): void {
    const pips = rounds.map((r) => {
      const call = r.call ?? 'no call';
      const label = `Round ${r.round}: ${call}, ${r.base} points${r.worst ? ', review this round' : ''}`;
      const tone = r.base === 100 ? 'is-best' : r.base === 50 ? 'is-ok' : 'is-miss';
      return `<span class="pip ${tone}${r.worst ? ' is-worst' : ''}" role="img" aria-label="${label}">${r.round}</span>`;
    });
    this.els.rRecap.innerHTML = pips.join('');
    const worst = rounds.find((r) => r.worst);
    this.setText(
      this.els.rRecapNote,
      worst ? `Round ${worst.round}: you called ${worst.call ?? 'nothing'}, ${worst.best} was best.` : '',
    );
  }

  private saveInitials(): void {
    if (this.phase !== 'result' || !this.lastSummary) return;
    const initials = safeInitials(this.letters.join(''));
    const entry = addEntry({
      initials,
      score: this.lastSummary.total,
      accuracy: this.lastSummary.accuracy,
      avgMs: this.lastSummary.avgDecisionMs,
      archetype: this.lastArchetype,
    });
    const rank = rankOf(entry.id, entry.day);
    this.setText(
      this.els.savedLine,
      rank ? `${initials} is number ${rank} on today's board.` : `${initials} is saved.`,
    );
    this.sound.clack();
    this.setPhase('saved');
    this.phaseT = 0;
  }

  // ---- input --------------------------------------------------------------

  /** One of the four tiles / keys 1-4 / arrows. */
  action(i: number, fromKey: boolean): void {
    if (this.paused) return;
    switch (this.phase) {
      case 'attract':
        if (fromKey) this.tray.press(i);
        this.startCountdown();
        return;
      case 'freeze': {
        const s = this.live;
        const call = CALLS[i];
        if (!s || !call || s.stage !== 'freeze') return;
        if (fromKey) this.tray.press(i);
        // Credit the time since the last frame too, so the speed bonus is exact.
        const sinceFrame = Math.min(100, Math.max(0, performance.now() - this.lastNow));
        this.commit(s, call, s.t + sinceFrame * this.cfg.timeScale);
        this.setPhase('outcome');
        return;
      }
      case 'result':
        if (this.guardT > 0) return;
        this.idleT = 0;
        if (fromKey) this.tray.press(i);
        if (i === 0) this.bumpLetter(1);
        else if (i === 2) this.bumpLetter(-1);
        else if (i === 1) {
          if (this.slot >= 2) this.saveInitials();
          else this.moveSlot(1);
        } else if (i === 3) this.moveSlot(-1);
        return;
      default:
        return;
    }
  }

  typeLetter(ch: string): void {
    if (this.phase !== 'result' || this.guardT > 0 || this.paused) return;
    const up = ch.toUpperCase();
    if (!LETTERS.includes(up)) return;
    this.idleT = 0;
    this.letters[this.slot] = up;
    if (this.slot < 2) this.slot++;
    this.renderLetters();
  }

  confirm(): void {
    if (this.phase === 'result' && this.guardT <= 0 && !this.paused) this.saveInitials();
  }

  skip(): void {
    if ((this.phase === 'result' || this.phase === 'saved') && !this.paused) this.toAttract();
  }

  backspace(): void {
    if (this.phase !== 'result' || this.guardT > 0 || this.paused) return;
    this.idleT = 0;
    this.moveSlot(-1);
  }

  tapLetter(slot: number): void {
    if (this.phase !== 'result' || this.guardT > 0 || this.paused) return;
    this.idleT = 0;
    if (this.slot === slot) this.bumpLetter(1);
    else {
      this.slot = slot;
      this.renderLetters();
    }
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  private bumpLetter(step: number): void {
    this.letters[this.slot] = cycleLetter(this.letters[this.slot] ?? 'A', step);
    this.renderLetters();
  }

  private moveSlot(step: number): void {
    this.slot = Math.min(2, Math.max(0, this.slot + step));
    this.renderLetters();
  }

  private renderLetters(): void {
    this.els.letterBtns.forEach((b, i) => {
      this.setText(b, this.letters[i] ?? 'A');
      b.classList.toggle('is-active', i === this.slot);
      b.setAttribute('aria-pressed', String(i === this.slot));
    });
  }

  // ---- render -------------------------------------------------------------

  private render(): void {
    const s = this.mode === 'attract' ? this.demo : this.phase === 'countdown' ? null : this.live;
    if (!s || s.done || this.mode === 'result') {
      if (this.mode === 'attract') this.renderNote(null);
      else if (this.phase === 'countdown') {
        this.setNote('Read the board. One call when it freezes.', 1, true);
      }
      return;
    }
    const sc = s.scenarios[s.index];
    if (!sc) return;
    const key = `${s.key}:${s.index}`;
    if (key !== this.cueKey) {
      this.cueKey = key;
      this.renderCues(sc, s);
      this.view.setScenario(sc, key);
    }
    const progress = s.stage === 'move' ? s.t / MOVE_MS : s.stage === 'outcome' ? s.t / OUTCOME_MS : 1;
    const frame = frameAt(sc, s.stage, progress, s.call, s.outcome);
    const ring = s.stage === 'move' ? Math.min(1, s.t / (MOVE_MS * 0.3)) : 1;
    this.view.apply(frame, ring);

    // Clock and drain bar
    if (s.stage === 'freeze') {
      const left = Math.max(0, 1 - s.t / sc.windowMs);
      this.tray.setClock(left, left < 0.12 ? 'lift' : 'rest', true);
    } else if (s.stage === 'outcome') {
      const d = s.decisions[s.decisions.length - 1];
      const left = d ? Math.max(0, 1 - d.elapsedMs / sc.windowMs) : 0;
      this.tray.setClock(left, d && d.call === null ? 'down' : 'rest', true);
    } else {
      this.tray.setClock(1, 'rest', false);
    }
    this.renderNote(s);
  }

  private renderNote(s: Session | null): void {
    if (this.mode === 'attract') {
      this.setNote('Press 1-4 or tap to play', 1, true);
      return;
    }
    if (!s) return;
    if (s.stage === 'outcome' && s.note) {
      const reveal = this.reduced.matches
        ? Math.min(1, (s.t - NOTE_START_MS) / 200)
        : (s.t - NOTE_START_MS) / NOTE_WRITE_MS;
      this.setNote(s.note, reveal, false);
    } else if (s.index === 0 && s.stage !== 'outcome') {
      this.setNote(s.stage === 'freeze' ? 'Your call.' : 'Watch the board.', 1, false, true);
    } else {
      this.setNote('', 1, false);
    }
  }

  private noteState = { text: '', cta: false, dim: false, clip: '' };
  private setNote(text: string, reveal: number, cta: boolean, dim = false): void {
    const n = this.noteState;
    if (n.text !== text) {
      this.els.noteText.textContent = text;
      n.text = text;
    }
    if (n.cta !== cta) {
      this.els.note.classList.toggle('is-cta', cta);
      n.cta = cta;
    }
    if (n.dim !== dim) {
      this.els.note.classList.toggle('is-dim', dim);
      n.dim = dim;
    }
    const r = Math.min(1, Math.max(0, reveal));
    const clip = r >= 1 ? 'none' : `inset(-10% ${((1 - r) * 100).toFixed(1)}% -10% 0)`;
    if (n.clip !== clip) {
      this.els.noteText.style.clipPath = clip;
      n.clip = clip;
    }
  }

  private renderCues(sc: Scenario, s: Session): void {
    const c = sc.cues;
    this.setText(this.els.push, `Pushing ${c.site}`);
    this.setText(this.els.clock, fmtClock(c.clock));
    this.setText(this.els.att, String(c.attackers));
    this.setText(this.els.def, String(c.defenders));
    this.setText(this.els.econ, c.economy === 'full buy' ? 'Full buy' : 'Light buy');
    this.setText(this.els.roundOf, `Call ${sc.index + 1} of ${s.scenarios.length}`);
    this.els.smokeChips.forEach((chip, i) => chip.classList.toggle('is-on', i < c.smokes));
    this.els.flashChips.forEach((chip, i) => chip.classList.toggle('is-on', i < c.flashes));
    this.setText(this.els.smokeLabel, c.smokes === 1 ? '1 smoke' : `${c.smokes} smokes`);
    this.setText(this.els.flashLabel, c.flashes === 1 ? '1 flash' : `${c.flashes} flashes`);
  }

  refreshBestToday(): void {
    const top = todayTop(localDay(), 1)[0];
    const ever = bestEver();
    const pick = top ?? ever;
    const label = top ? "Today's best" : ever ? 'Best ever' : "Nobody on today's board yet.";
    const value = pick ? `${safeInitials(pick.initials)} ${fmtScore(pick.score)}` : '';
    const key = `${label}|${value}`;
    if (this.bestKey === key) return;
    this.bestKey = key;
    const span = document.createElement('span');
    span.textContent = label;
    const nodes: Node[] = [span];
    if (value) {
      const strong = document.createElement('strong');
      strong.textContent = value;
      nodes.push(strong);
    }
    this.els.bestToday.replaceChildren(...nodes);
  }
  private bestKey = '';

  // ---- effects ------------------------------------------------------------

  private slam(call: Call | null, sc: Scenario): void {
    const st = this.els.stamp;
    st.textContent = call ?? 'NO CALL';
    st.classList.toggle('is-none', call === null);
    const at = sc.cues.site === 'A' ? { x: 516, y: 497 } : { x: 1084, y: 497 };
    const pos = BoardView.pct(at);
    st.style.left = pos.left;
    st.style.top = pos.top;
    st.style.translate = '-50% -50%';
    st.classList.add('is-on');
    const rate = this.cfg.timeScale;
    if (this.reduced.matches) {
      st.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }).playbackRate = rate;
      return;
    }
    const tile = call ? this.tray.tiles[CALLS.indexOf(call)] : null;
    let from = 'translate(0, -40px) scale(1.3)';
    if (tile) {
      const a = tile.getBoundingClientRect();
      const b = st.getBoundingClientRect();
      const dx = a.left + a.width / 2 - (b.left + b.width / 2);
      const dy = a.top + a.height / 2 - (b.top + b.height / 2);
      from = `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px) scale(0.9)`;
    }
    st.animate(
      [
        { transform: from, offset: 0 },
        { transform: 'translate(0, 0) scale(1.18)', offset: 0.7 },
        { transform: 'translate(0, 0) scale(1)', offset: 1 },
      ],
      { duration: 260, easing: 'cubic-bezier(.3,.7,.4,1)' },
    ).playbackRate = rate;
    if (this.mode === 'play') {
      this.els.board.animate(
        [{ translate: '0 0' }, { translate: '-3px 2px' }, { translate: '3px -1px' }, { translate: '0 0' }],
        { duration: 200, delay: 180 },
      ).playbackRate = rate;
    }
  }

  private hideStamp(): void {
    this.els.stamp.classList.remove('is-on', 'is-none');
  }

  private thump(): void {
    if (this.reduced.matches) return;
    this.els.surface.animate([{ scale: '1' }, { scale: '1.004' }, { scale: '1' }], { duration: 240 }).playbackRate =
      this.cfg.timeScale;
  }

  private setText(node: HTMLElement, value: string): void {
    if (this.text.get(node) === value) return;
    this.text.set(node, value);
    node.textContent = value;
  }

  /** Read-only state for e2e tests. */
  snapshot() {
    return {
      phase: this.phase,
      mode: this.mode,
      index: this.live?.index ?? -1,
      decisions: this.live?.decisions.length ?? 0,
      score: this.live ? this.live.decisions.reduce((a, d) => a + d.points, 0) : 0,
      demoIndex: this.demo.index,
      demoCount: this.demoCount,
      nodes: document.getElementsByTagName('*').length,
      chosenTiles: document.querySelectorAll('.tile.is-chosen').length,
      stampOn: this.els.stamp.classList.contains('is-on'),
      resultHidden: this.els.result.hidden,
      letters: this.letters.join(''),
    };
  }
}
