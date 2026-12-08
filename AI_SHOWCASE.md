# AI showcase: building Shotcaller v3 with JetBrains Junie

Shotcaller v1 and v2 (the game, engine, booth loop, leaderboard) were built before this entry was prepared;
see `git log`. They were not made with a JetBrains tool. The **v3 update** below was done with
**Junie CLI 26.12.1** (JetBrains), run headless inside the repo, with the model routed through OpenRouter
(bring-your-own-key). Each task was one prompt in one session, and none of the files Junie wrote were edited by hand.

## Task 1: harden storage, CSV export, store tests

Prompt: make `loadEntries()` in `src/store.ts` reject corrupted localStorage records, add unit tests for the
store, add a staff-panel "Export today CSV" button with a pure, tested CSV builder, then run typecheck and tests.

- Run 1 (`gemini-3-flash-preview`) edited `src/store.ts`, then died with `Failed to build 'issue.md.junie_standalone'`.
- Run 2 (`claude-haiku-5-5`, told to review the partial work and finish): kept the `store.ts` change, added
  `buildCSV`, the button in `index.html` and `src/main.ts`, and `tests/engine/store.test.ts`; it ran typecheck
  and tests itself. 38 model calls, about $0.017 by Junie's own usage report.
- Result: 35 to 46 unit tests.

## Task 2: round recap on the result card (the fan-facing change)

Prompt: add a "Round recap" to the result card: a pure `buildRecap()` in `src/engine/recap.ts` (per-round call,
best call, base points, worst round to review), tests, and a UI strip of ten coloured pips with a one-line
note in the coach voice. Keep text at 24px+ for 3 m legibility, do not touch scoring or rules.

- One run (`claude-haiku-5-5`): created `src/engine/recap.ts` and `tests/engine/recap.test.ts`, edited
  `index.html`, `src/ui/game.ts`, `src/styles/game.css`. Junie said it had not checked the layout visually.
- I checked it myself: screenshots at 1920x1080, 1280x800 and 390x844 (`npm run shots`), no overflow or
  console errors. Result: 46 to 51 unit tests, Playwright e2e still 9/9, typecheck clean, build clean.

## What did not work

- The first run crashed mid-edit and had to be restarted with a different main model.
- Junie did not verify visuals on its own, so layout was checked by hand with the screenshot script.

## Reproduce

```sh
curl -fsSL https://junie.jetbrains.com/install.sh | bash
export JUNIE_OPENROUTER_API_KEY=...   # BYOK, or use --auth with a JetBrains token
junie --provider openrouter --model claude-haiku-5-5 --trust-project "<prompt>"
```
