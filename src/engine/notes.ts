// Coach's notes. Each note is built from the scenario's own cues (counts, clock, numbers),
// so two scenarios with the same answer still read differently. One line, short enough to
// sit on the board at 40px+ on a 1080p TV.

import { enemiesAtCurrent, enemiesAtOther, otherSite } from './rules';
import type { Call, Scenario } from './types';

export const NO_CALL_NOTE = 'No call. The team froze.';
export const NOTE_MAX = 52;

const WORDS = ['nobody', 'one', 'two', 'three', 'four', 'five'];
const w = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function coachNote(s: Scenario, call: Call | null): string {
  if (call === null) return NO_CALL_NOTE;
  const c = s.cues;
  const X = c.site;
  const Y = otherSite(c.site);
  const n = enemiesAtCurrent(c);
  const m = enemiesAtOther(c);
  const a = c.attackers;
  const d = c.defenders;
  const t = c.clock;
  const vs = `${a}v${d}`;
  const partial = s.scores[call] === 50;
  const outnumbered = a <= 2 && d >= 4;

  switch (s.best) {
    case 'ROTATE':
      switch (call) {
        case 'ROTATE': return `${X} had ${w(n)}. Rotating to ${Y} was free.`;
        case 'PEEK': return `${X} had ${w(n)}, ${Y} had ${w(m)}. Never peek a stack.`;
        case 'FAKE': return partial
          ? `${X} had ${w(n)}. No need to fake, just go ${Y}.`
          : `No smokes to fake with. ${X} had ${w(n)}, rotate.`;
        case 'SAVE': return partial
          ? `${vs} into ${w(n)} on ${X}. Fine, but ${Y} was open.`
          : `${t}s left and ${Y} had ${w(m)}. Too early to save.`;
      }
      break;
    case 'PEEK':
      switch (call) {
        case 'PEEK': return `${X} had ${w(n)}. Flash it, ${vs} takes that.`;
        case 'ROTATE': return partial
          ? `${X} had ${w(n)}. Rotating works, peeking was faster.`
          : `${X} had ${w(n)}, ${Y} had ${w(m)}. Wrong way.`;
        case 'FAKE': return partial
          ? `${X} had ${w(n)}. No need to fake a light site.`
          : c.smokes === 0
            ? `No smoke to fake with. ${X} had ${w(n)}, hit it.`
            : `${t}s left is no time to fake. ${X} had ${w(n)}.`;
        case 'SAVE': return `${vs} with a flash left. Saving threw the round.`;
      }
      break;
    case 'SAVE':
      switch (call) {
        case 'SAVE': return outnumbered
          ? `${vs}. Keep the rifles for next round.`
          : `${t}s and no utility. Saving was right.`;
        case 'PEEK': return outnumbered
          ? `${vs}. That peek just fed them rifles.`
          : `${t}s and no flash. That peek was a coin flip.`;
        case 'ROTATE': return partial
          ? `${vs}. Slipping away works, saving was cleaner.`
          : outnumbered
            ? `${vs} with ${t}s left. Nowhere to rotate. Save.`
            : `${t}s left. No time to rotate. Save.`;
        case 'FAKE': return outnumbered
          ? `${vs}. No fake beats those numbers. Save.`
          : `${t}s and no smokes. Nothing to fake with.`;
      }
      break;
    case 'FAKE':
      switch (call) {
        case 'FAKE': return `${cap(w(c.spotted.A))} on A, ${w(c.spotted.B)} on B. Smoke one, hit the other.`;
        case 'ROTATE': return partial
          ? `${c.spotted.A} on A, ${c.spotted.B} on B. Rotating works, a fake was better.`
          : `${Y} had ${w(m)}, more than ${X}. Fake to pull them first.`;
        case 'PEEK': return partial
          ? `${X} had ${w(n)}, but ${c.flashes === 0 ? 'no flash' : `only ${vs}`}. Fake it.`
          : `${X} had ${w(n)}. Dry peek. A smoke fake was free.`;
        case 'SAVE': return `${t}s left and a smoke. Way too early to save.`;
      }
      break;
  }
  return NO_CALL_NOTE;
}
