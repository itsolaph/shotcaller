# How Junie was used on Shotcaller

Shotcaller v1 and v2 were built before this entry was prepared (see `git log`). For the contest, the v3 update
was done with **Junie CLI 26.12.1** (JetBrains) running headless in the repo, with a model routed through
OpenRouter (bring-your-own-key). One prompt, one session, no hand edits to the files Junie wrote.

## The prompt (summary)

1. Harden `loadEntries()` in `src/store.ts` so one corrupted localStorage record can never break the leaderboard.
2. Add unit tests for the store (`tests/engine/store.test.ts`): corrupt JSON, non-array, malformed records,
   ordering and tie-break, top-25 trim, `rankOf`, `clearDay`.
3. Add an "Export today CSV" button to the staff panel, with the CSV builder as a pure, tested function.
4. Run `npm run typecheck` and `npm test`, fix what fails, do not run e2e.

## What happened

- Run 1 (`gemini-3-flash-preview`): edited `src/store.ts`, then died with `Failed to build 'issue.md.junie_standalone'`.
- Run 2 (`claude-haiku-5-5` as main agent, told to review and finish the partial work): kept the `store.ts` edit,
  wrote `buildCSV`, the staff button in `index.html` and `src/main.ts`, and `tests/engine/store.test.ts`, then ran
  typecheck and tests itself. Junie's own usage report: 15 + 23 model calls, about $0.017.
- Tests went from 35 to 46 passing. `npm run typecheck` is clean and the Playwright suite is still 9/9.

## What I changed myself

Nothing in the files Junie wrote. I reviewed the diff, re-ran typecheck, unit tests and e2e, and committed.

## Reproduce

```sh
curl -fsSL https://junie.jetbrains.com/install.sh | bash
export JUNIE_OPENROUTER_API_KEY=...   # BYOK, or use --auth with a JetBrains token
junie --provider openrouter --model claude-haiku-5-5 --trust-project "<prompt above>"
```
