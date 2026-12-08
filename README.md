# Shotcaller

A 60-second shotcaller drill for an esports event booth.

A fan steps up and becomes the in-game leader of an attacking five-stack in an original, abstract
tactical shooter. The screen is a coach's magnetic tactics board. Each round plays about 2.5 seconds
of movement, then the board **freezes**: you get one call, with one key.

| Key | Arrow / WASD | Call |
| --- | --- | --- |
| 1 | Up / W | PEEK |
| 2 | Right / D | ROTATE |
| 3 | Down / S | SAVE |
| 4 | Left / A | FAKE |

The board fast-forwards to show what your call did, and the coach writes one line on the board about
why ("B had four. Rotating to A was free."). Ten rounds, about a minute. At the end you get your score,
your share of best calls, your average decision time, an IGL profile and a ten-pip round recap (green best,
blue defensible, red wrong) with a line on the round to review, then you put your initials on today's board.
Staff can export today's board as a CSV from the staff panel.

Everyone who plays on the same day gets the **same ten rounds in the same order**, so the daily
leaderboard is fair.

Built for the Cloud9 x JetBrains "Sky's the Limit" 2026 booth (Event Mini Game category).

## Running it at a booth

Everything is static and works fully offline. There is no backend and nothing is fetched from the network.

```sh
npm install
npm run build        # outputs dist/
npm run preview      # serves dist/ on http://localhost:4191
```

`dist/` uses a relative base, so it can also be served by any static file server.

1. **Game screen** (the TV, 1920x1080): open `http://localhost:4191/index.html` and press **F11** for full screen.
2. **Leaderboard screen** (second monitor on the same machine): open `http://localhost:4191/board.html` in a
   second browser window, drag it to the other monitor and press **F11**.

Both windows must be the same browser profile on the same machine: they share `localStorage`, and
`board.html` updates live through a `BroadcastChannel` plus the `storage` event. It rolls over to the
new day's board at midnight without a reload.

When nobody is playing, the game runs an **attract mode**: the board plays a demo run by itself (an AI
caller makes the calls) under "Press 1-4 or tap to play". Any of keys 1-4, the arrows, a tile or a tap on
the board starts a run. The result screen returns to attract mode on its own after 20 seconds without
input, so the next fan always finds a clean board.

The game also plays on a phone (tap the tiles), for anyone who opens the link there.

### Staff controls

Press **Shift + Ctrl + K** on the game screen to open the staff panel. It pauses the game and offers:

- **Clear today's board** (press twice to confirm)
- **Sound on/off** (remembered on this machine)
- The build version

Fans never see it otherwise. Close it with **Esc** or the Close button.

### URL flags

- `?seed=anything` replaces the daily seed (the local date, `YYYY-MM-DD`) for testing.
- `?fast=1` runs game time at 10x; `?fast=N` runs it at N x. It also exposes a read-only debug snapshot
  used by the e2e tests. Not for the booth.

## Controls

- **Calls:** keys 1-4, arrow keys, WASD, or the four big tiles in the marker tray (mouse or touch). Any of
  those, plus Space or Enter, starts a run from attract mode.
- **Initials:** up and down change the letter, right moves on (and saves on the last letter), left or
  Backspace moves back, Enter saves, Esc skips. You can also type letters, tap a letter to select it (tap
  again to cycle it), or use the tiles, which turn into UP / NEXT / DOWN / BACK on the result screen.

## The decision rules

Every scenario shows all the cues the score depends on: the site being pushed (circled letter, ink
arrow, "Pushing B"), red pucks spotted at A, at B and in mid, the alive tally ("3 v 2"), the round clock
and the utility magnets (smokes, flashes). The economy line is flavour and no rule reads it.

Each call scores **100** (best), **50** (defensible) or **0** (wrong). The generator only emits scenarios
where exactly one best rule fires (checked over 10,000 seeds in the unit tests). The rules live in
[`src/engine/rules.ts`](src/engine/rules.ts), one commented function each.

| Best call | Fires when |
| --- | --- |
| **SAVE** | we have 2 or fewer alive and they have 4 or more, **or** under 10 s are left and we hold no utility |
| **ROTATE** | the pushed site shows 3+ enemies, the other site shows 1 or fewer, and 25+ s are left |
| **PEEK** | the pushed site shows 1 or fewer, we are not down on numbers, and we hold a flash |
| **FAKE** | A and B show enemy counts within 1 of each other, we hold a smoke, and 35+ s are left |

Partial credit (50) for a call that is not the best:

| Best was | Call | Scores 50 when |
| --- | --- | --- |
| SAVE | ROTATE | outnumbered (2 v 4+) with 20+ s left: slipping away keeps the guns alive |
| ROTATE | FAKE | we hold a smoke: faking the stacked site still lands us on the light one |
| ROTATE | SAVE | we are down on numbers: cautious, not wrong |
| PEEK | ROTATE | the other site is just as light (1 or fewer) |
| PEEK | FAKE | we hold a smoke and 20+ s are left |
| FAKE | ROTATE | the other site shows no more enemies than the pushed one |
| FAKE | PEEK | the pushed site shows 1 or fewer |

Everything else scores 0. Tie-break order (only for hand-made states, never generated):
SAVE, ROTATE, PEEK, FAKE.

**Timing.** The decision window is 3.0 s for rounds 1-3, 2.2 s for rounds 4-7 and 1.5 s for rounds 8-10.
Points per round = base x speed factor, rounded, where the factor runs from 1.5 for an instant call down to
1.0 at the end of the window. A perfect run is 1,500. No call before the window closes scores 0, and the
coach writes "No call. The team froze."

**IGL profile.** Gambler if at most 40% of calls were best, at least 5 calls were made and the average call
came in the first half of the window. Otherwise the largest of: PEEK calls (Aggressor), correct FAKE and
ROTATE calls (Strategist), SAVE calls (Anchor). The card shows the stat that decided it.

## Design notes

**One world, one object.** The whole screen is a coach's magnetic tactics board on a concrete booth wall:
white enamel with a 40px grid and a few ghost marks of old drawings, a brushed aluminium frame, and a
marker tray along the bottom. Pucks are round magnets (blue attackers, coral defenders) with a rim
highlight and a hard shadow. Arrows, the site loop and notes are in near-black marker; smokes are circles
in green marker, drawn stroke by stroke.

**The bold element** is the four call tiles in the tray: chunky magnetic tiles with a key number and the
call word in Archivo at its widest width (125) and weight 800. They sit matte grey while the board moves,
light up blue the moment it freezes, press down on input, and the chosen tile slams onto the board.
The timer is a chess clock at the end of the tray whose flag drops if you run out of time, plus a thin
draining bar along the tray edge for spectators further away.

**Readable from 3 metres.** At 1080p the tactical map spans ~1427 x 678 px (+33% area over v1), call words
are 58px+, the coach's note is 48px+, and all HUD, result, and leaderboard labels stay at 24px+ with dark
ink contrast (all asserted in the e2e tests). Map labels A, B and MID are hand-drawn SVG paths, not a font.

**SVG, not Canvas, for the board.** The board is mostly marker strokes and a handful of magnets.
SVG keeps them crisp at any pixel density (booth TV, laptop, phone), gives the "drawn in marker" effect
for free through `stroke-dashoffset` on paths with `pathLength="1"`, and keeps every puck inspectable in
e2e tests. The board is built once from a fixed pool (5 blue pucks, 5 red, 3 smokes, one arrow, one
loop) and only attributes change afterwards, so the DOM node count is identical after hours of attract
mode (checked in the e2e tests).

**One clock.** A single `requestAnimationFrame` loop drives a game clock (scaled by `?fast`). Puck
positions are a pure function of (scenario, stage, progress), so nothing accumulates and attract mode
cannot drift. Nothing waits on CSS `animationend`, so reduced motion or fast-forwarding cannot stall the
game, and the frame delta is clamped so a hidden tab cannot skip phases.

**Sound** is synthesized with WebAudio: a heartbeat during the freeze, a clack on a call, a short sting
for the result of each call, marker squeaks while the note is written, and a short fanfare on the result
card. Audio starts on the first input; attract mode is silent.

**Reduced motion** removes the board thump and shake, shortens the tile slam to a fade and writes the
note almost at once. Focus is always visible.

## Development

```sh
npm run dev          # Vite dev server on port 5191 (or: node scripts/dev-start.mjs to run it detached)
npm test             # engine unit tests (Vitest)
npm run test:e2e     # builds, serves dist/ with vite preview, runs the Playwright e2e specs
npm run shots        # screenshots of every state at 1920x1080, 1280x800 and 390x844 (needs the dev server)
```

The e2e specs use `playwright-core` with the system Chrome at `/usr/bin/google-chrome`.

```
src/engine/   pure TypeScript, no DOM: prng, map, rules, generator, scoring, profile,
              notes, outcome, choreography, timeline, initials, ai caller
src/ui/       board view (SVG), tray (tiles, chess clock), game director
src/audio.ts  WebAudio synth
src/store.ts  leaderboard in localStorage + BroadcastChannel, validation, CSV export
tests/engine  Vitest unit tests
tests/e2e     Playwright specs (run through scripts/e2e.mjs)
```

## Built with JetBrains Junie

The v3 update (hardened leaderboard storage, store unit tests, staff "Export today CSV" button) was written by
JetBrains Junie CLI running headless. The prompt, what went wrong on the first run, and the usage numbers are in
[`AI_SHOWCASE.md`](docs/JUNIE.md).

## Credits

- **Archivo** typeface by Omnibus-Type, licensed under the SIL Open Font License 1.1, self-hosted
  through `@fontsource-variable/archivo`.
- "Harbor Nine", the scenarios and every name in the game are original. No game assets, logos or names
  from any published title are used.

## License

MIT. See [LICENSE](LICENSE).
