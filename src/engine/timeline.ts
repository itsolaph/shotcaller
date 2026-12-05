// Timing for one run, all in ms of game time (the clock that ?fast=N scales).

export const COUNTDOWN_MS = 3000;
export const MOVE_MS = 2500;
/** Fast-forward after the call. The note starts writing partway through. */
export const OUTCOME_MS = 1500;
export const NOTE_START_MS = 450;
export const NOTE_WRITE_MS = 900;
/** Time to read the note before the next scenario starts. */
export const NOTE_HOLD_MS = 1100;
/** Beat between the outcome and the result card. */
export const RESULT_DELAY_MS = 600;
/** Result + initials screen returns to attract after this long without input. */
export const RESULT_IDLE_MS = 20000;
/** Confirmation line after saving initials, then back to attract. */
export const SAVED_MS = 2600;
/** Inputs are ignored this long after the result card appears, so a mashed key cannot leak in. */
export const RESULT_INPUT_GUARD_MS = 700;
/** One heartbeat during the freeze every this many ms. */
export const HEARTBEAT_MS = 620;
