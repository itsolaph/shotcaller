import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser } from 'playwright-core';
import { BASE, freshContext, launch, phase, snapshot, waitPhase, watch } from './helpers';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
});

describe('booth loop', () => {
  it('(a) attract -> start -> 10 calls by key -> result -> initials -> board.html shows the entry', async () => {
    const problems: string[] = [];
    const ctx = await freshContext(browser);
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?seed=e2e-a&fast=2`);
    await page.evaluate(() => localStorage.clear());

    // The leaderboard monitor, open in its own window on the same machine.
    // (It ends up as a background tab here, so it is polled on an interval, not rAF.)
    const board = await ctx.newPage();
    watch(board, problems);
    await board.goto(`${BASE}/board.html`);
    await board.waitForSelector('#lb-empty:not([hidden])');

    await page.bringToFront();
    await page.reload();
    await waitPhase(page, 'attract');
    // Record every coach's note as it is written.
    await page.evaluate(() => {
      const w = window as any;
      w.__notes = [];
      const el = document.getElementById('note-text') as HTMLElement;
      new MutationObserver(() => {
        if (document.body.dataset.phase === 'outcome' && el.textContent) w.__notes.push(el.textContent);
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });

    // Readability floors at 1080p.
    const sizes = await page.evaluate(() => ({
      tile: parseFloat(getComputedStyle(document.querySelector('.tile-word') as Element).fontSize),
      note: parseFloat(getComputedStyle(document.querySelector('.note') as Element).fontSize),
      family: getComputedStyle(document.body).fontFamily,
    }));
    expect(sizes.tile).toBeGreaterThanOrEqual(56);
    expect(sizes.note).toBeGreaterThanOrEqual(40);
    expect(sizes.family).toContain('Archivo');

    await page.keyboard.press('ArrowLeft'); // any mapped key starts a run
    await waitPhase(page, 'countdown');
    const keys = ['1', '2', '3', '4', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', '2', '1'];
    for (let i = 0; i < 10; i++) {
      await waitPhase(page, 'freeze');
      await page.keyboard.press(keys[i] as string);
      await page.waitForFunction((n) => {
        const s = (window as any).__shotcaller.snapshot();
        return s.decisions === n;
      }, i + 1, { polling: 'raf' });
      const s = await snapshot(page);
      expect(s.index).toBe(i);
    }
    await waitPhase(page, 'result');
    // Ten notes, each citing the scenario's own counts or clock.
    const notes = (await page.evaluate(() => (window as any).__notes)) as string[];
    expect(notes).toHaveLength(10);
    for (const n of notes) expect(n).toMatch(/\d|nobody|one|two|three|four|five|froze/i);
    const final = await snapshot(page);
    expect(final.decisions).toBe(10);
    const shown = await page.textContent('#r-score');
    expect(Number((shown ?? '').replace(/,/g, ''))).toBe(final.score);
    expect(await page.textContent('#r-arch')).toMatch(/Aggressor|Strategist|Anchor|Gambler/);
    expect(await page.textContent('#r-stat')).not.toBe('');

    await page.waitForTimeout(400); // past the input guard
    await page.keyboard.press('a');
    await page.keyboard.press('c');
    await page.keyboard.press('e');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'saved');
    expect(await page.textContent('#saved-line')).toMatch(/ACE is number 1/);

    // Live update on the second page, no reload.
    await board.waitForFunction(() => document.querySelector('#lb-list .lb-row')?.textContent?.includes('ACE'), null, {
      timeout: 5000,
      polling: 100,
    });
    expect(await board.textContent('#lb-best-initials')).toBe('ACE');

    await waitPhase(page, 'attract', 10_000);
    const back = await snapshot(page);
    expect(back.resultHidden).toBe(true);
    expect(back.chosenTiles).toBe(0);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('(b) no input: every call times out, the team freezes, and the result returns to attract by itself', async () => {
    const problems: string[] = [];
    const ctx = await freshContext(browser);
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?seed=e2e-b&fast=10`);
    await waitPhase(page, 'attract');
    await page.click('.tile[data-action="2"]');
    await waitPhase(page, 'outcome');
    await page.waitForFunction(() => document.getElementById('note-text')?.textContent === 'No call. The team froze.', null, {
      polling: 'raf',
    });
    expect(await page.textContent('#stamp')).toBe('NO CALL');
    await waitPhase(page, 'result');
    const s = await snapshot(page);
    expect(s.decisions).toBe(10);
    expect(s.score).toBe(0);
    expect(await page.textContent('#r-score')).toBe('0');
    expect(await page.textContent('#r-avg')).toBe('No calls');
    // 20 s of game time without input -> attract (2 s real at 10x).
    await waitPhase(page, 'attract', 15_000);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('(c) 30 full runs in one page: heap stays within 20% and nothing leaks between runs', async () => {
    const problems: string[] = [];
    const ctx = await freshContext(browser);
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?seed=e2e-c&fast=20`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await waitPhase(page, 'attract');

    // An in-page player: start, call at every freeze, save initials, repeat.
    await page.evaluate(() => {
      const w = window as any;
      w.__runs = [];
      w.__auto = true;
      let n = 0;
      const key = (code: string, key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
      const codes = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit2', 'Digit3', 'Digit1'];
      new MutationObserver(() => {
        if (!w.__auto) return;
        const p = document.body.dataset.phase;
        if (p === 'attract') {
          w.__runs.push(w.__shotcaller.snapshot());
          setTimeout(() => w.__auto && key('Digit1', '1'), 30);
        } else if (p === 'freeze') {
          const c = codes[n++ % codes.length] as string;
          key(c, c.slice(-1));
        } else if (p === 'result') {
          // Like a player: type, then press Enter until it takes (the first presses
          // can land inside the post-result input guard).
          const typeAndSave = () => {
            if (document.body.dataset.phase !== 'result') return;
            key('KeyR', 'r');
            key('KeyU', 'u');
            key('KeyN', 'n');
            key('Enter', 'Enter');
            setTimeout(typeAndSave, 80);
          };
          setTimeout(typeAndSave, 80);
        }
      }).observe(document.body, { attributes: true, attributeFilter: ['data-phase'] });
      key('Digit1', '1');
    });

    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
    };
    const runsDone = () => page.evaluate(() => (window as any).__runs.length as number);
    const waitRuns = async (n: number) => {
      await page.waitForFunction((k) => (window as any).__runs.length >= k, n, { timeout: 200_000, polling: 250 });
    };

    // Baseline after two warm-up runs (JIT, fonts, first storage writes).
    await waitRuns(3);
    const baseline = await heap();
    await waitRuns(31);
    await page.evaluate(() => ((window as any).__auto = false));
    await waitPhase(page, 'attract', 20_000);
    const final = await heap();
    const runs = (await page.evaluate(() => (window as any).__runs)) as Array<Record<string, unknown>>;

    expect(await runsDone()).toBeGreaterThanOrEqual(31);
    console.log(`heap baseline ${(baseline / 1e6).toFixed(2)} MB, after 30 runs ${(final / 1e6).toFixed(2)} MB`);
    expect(final).toBeLessThanOrEqual(baseline * 1.2);

    // Every return to attract is a clean slate.
    const after = runs.slice(1);
    const nodes = new Set(after.map((r) => r.nodes));
    expect(nodes.size).toBe(1);
    for (const r of after) {
      expect(r.mode).toBe('attract');
      expect(r.index).toBe(-1);
      expect(r.decisions).toBe(0);
      expect(r.score).toBe(0);
      expect(r.chosenTiles).toBe(0);
      expect(r.stampOn).toBe(false);
      expect(r.resultHidden).toBe(true);
      expect(r.letters).toBe('AAA');
    }
    // Every run reached the board (25 per day are kept).
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shotcaller.v1.entries') ?? '[]'));
    expect(saved.length).toBe(25);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('(d) attract mode runs 10 minutes of fast-forwarded demo without errors or DOM growth', async () => {
    const problems: string[] = [];
    const ctx = await freshContext(browser);
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?fast=20`);
    await waitPhase(page, 'attract');
    const start = await snapshot(page);
    const gameMs = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          // Measure game time the same way the loop does: clamped real dt x 20.
          let last = performance.now();
          let total = 0;
          const tick = (now: number) => {
            total += Math.min(100, now - last) * 20;
            last = now;
            if (total >= 10 * 60 * 1000) resolve(total);
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    const end = await snapshot(page);
    expect(gameMs).toBeGreaterThanOrEqual(600_000);
    expect(await phase(page)).toBe('attract');
    // ~62 s of game time per demo run: at least eight fresh demo runs in ten minutes.
    const runs = (end.demoCount - start.demoCount + 10000) % 10000;
    console.log(`attract: ${(gameMs / 60000).toFixed(1)} game minutes, ${runs} demo runs`);
    expect(runs).toBeGreaterThanOrEqual(8);
    expect(end.nodes).toBe(start.nodes);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('has no horizontal scroll at 1920x1080, 1280x800 and 390x844, on both pages', async () => {
    for (const [w, h] of [
      [1920, 1080],
      [1280, 800],
      [390, 844],
    ] as const) {
      const ctx = await freshContext(browser, w, h);
      const page = await ctx.newPage();
      for (const url of ['index.html', 'board.html']) {
        await page.goto(`${BASE}/${url}`);
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        expect(m[0], `${url} at ${w}x${h}`).toBeLessThanOrEqual(m[1] as number);
      }
      await ctx.close();
    }
  });

  it('plays by touch on a phone, and the first tap starts audio without warnings', async () => {
    const problems: string[] = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?seed=e2e-touch&fast=2`);
    await waitPhase(page, 'attract');
    expect((await snapshot(page)).audio).toBe('none');
    await page.tap('.tile[data-action="0"]');
    await waitPhase(page, 'countdown');
    await waitPhase(page, 'freeze');
    await page.tap('.tile[data-action="3"]');
    await page.waitForFunction(() => (window as any).__shotcaller.snapshot().decisions === 1, null, { polling: 'raf' });
    expect(await page.textContent('#stamp')).toBe('FAKE');
    expect((await snapshot(page)).audio).toBe('running');
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('respects reduced motion: no thump or shake, the note still ends fully written', async () => {
    const problems: string[] = [];
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?seed=e2e-rm`);
    await waitPhase(page, 'attract');
    await page.keyboard.press('1');
    await waitPhase(page, 'freeze', 15_000);
    await page.waitForTimeout(700); // at least one heartbeat
    await page.keyboard.press('2');
    await page.waitForTimeout(150);
    const anims = await page.evaluate(() => ({
      board: (document.querySelector('.board') as HTMLElement).getAnimations().length,
      surface: (document.querySelector('.surface') as HTMLElement).getAnimations().length,
    }));
    expect(anims).toEqual({ board: 0, surface: 0 });
    await page.waitForTimeout(900);
    const clip = await page.evaluate(() => (document.getElementById('note-text') as HTMLElement).style.clipPath);
    expect(clip).toBe('none');
    expect((await page.textContent('#note-text'))?.length).toBeGreaterThan(10);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('staff panel opens only on Shift+Ctrl+K and clears today\'s board', async () => {
    const ctx = await freshContext(browser);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/index.html?fast=2`);
    await page.evaluate(() => {
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem(
        'shotcaller.v1.entries',
        JSON.stringify([{ id: 'x', initials: 'ZED', score: 900, accuracy: 0.5, avgMs: 1000, archetype: 'Anchor', day, at: 1 }]),
      );
    });
    expect(await page.isVisible('#staff')).toBe(false);
    await page.keyboard.press('Control+Shift+K');
    expect(await page.isVisible('#staff')).toBe(true);
    expect(await page.textContent('#staff-version')).toMatch(/^Build \d+\.\d+\.\d+/);
    // Game input is ignored while the panel is open.
    await page.keyboard.press('1');
    expect(await phase(page)).toBe('attract');
    await page.click('#staff-clear');
    await page.click('#staff-clear');
    expect(await page.textContent('#staff-msg')).toMatch(/cleared/);
    const left = await page.evaluate(() => JSON.parse(localStorage.getItem('shotcaller.v1.entries') ?? '[]').length);
    expect(left).toBe(0);
    await page.click('#staff-sound');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('shotcaller.v1.settings') ?? '{}').muted)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await page.isVisible('#staff')).toBe(false);
    await ctx.close();
  });

  it('v2 TV layout: enlarged tactical map (+30%+) and 3-meter label legibility with zero overlap at 1920x1080', async () => {
    const problems: string[] = [];
    const ctx = await freshContext(browser, 1920, 1080);
    const page = await ctx.newPage();
    watch(page, problems);
    await page.goto(`${BASE}/index.html?seed=e2e-v2&fast=4`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await waitPhase(page, 'attract');

    // Attract map area (+30%+ over v1's 727,616 px^2) and attract-mode legibility.
    const attract = await page.evaluate(() => {
      const map = (document.getElementById('map') as Element).getBoundingClientRect();
      const px = (sel: string) => parseFloat(getComputedStyle(document.querySelector(sel) as Element).fontSize);
      const tileOverlaps: string[] = [];
      for (const tile of document.querySelectorAll('.tile')) {
        const key = (tile.querySelector('.tile-key') as Element).getBoundingClientRect();
        const word = (tile.querySelector('.tile-word') as Element).getBoundingClientRect();
        const overlapX = Math.min(key.right, word.right) - Math.max(key.left, word.left);
        const overlapY = Math.min(key.bottom, word.bottom) - Math.max(key.top, word.top);
        if (overlapX > 0 && overlapY > 0) tileOverlaps.push(tile.textContent?.trim() ?? 'tile');
      }
      return {
        mapW: map.width,
        mapH: map.height,
        mapArea: map.width * map.height,
        brandTitle: px('.brand-title'),
        brandLine: px('.brand-line'),
        bestToday: px('.best-today'),
        credit: px('.credit'),
        note: px('.note'),
        tileWord: px('.tile-word'),
        tileKey: px('.tile-key'),
        tileOverlaps,
      };
    });
    expect(attract.mapW).toBeGreaterThanOrEqual(1400);
    expect(attract.mapH).toBeGreaterThanOrEqual(665);
    expect(attract.mapArea).toBeGreaterThanOrEqual(945_000);
    expect(attract.brandTitle).toBeGreaterThanOrEqual(28);
    expect(attract.brandLine).toBeGreaterThanOrEqual(20);
    expect(attract.bestToday).toBeGreaterThanOrEqual(24);
    expect(attract.credit).toBeGreaterThanOrEqual(20);
    expect(attract.note).toBeGreaterThanOrEqual(44);
    expect(attract.tileWord).toBeGreaterThanOrEqual(56);
    expect(attract.tileKey).toBeGreaterThanOrEqual(24);
    expect(attract.tileOverlaps).toEqual([]);

    // Start run and verify gameplay freeze + outcome HUD labels (>= 24px, zero overlap/clipping).
    await page.keyboard.press('Space');
    await waitPhase(page, 'freeze');
    const freeze = await page.evaluate(() => {
      const map = (document.getElementById('map') as Element).getBoundingClientRect();
      const labels = [...document.querySelectorAll('.cue-label')].filter((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
      });
      const minLabel = Math.min(...labels.map((el) => parseFloat(getComputedStyle(el).fontSize)));
      const overlaps: string[] = [];
      for (const el of document.querySelectorAll('.side-left *, .side-right *')) {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (el.closest('.side-left') && r.right > map.left + 1) overlaps.push(`left:${el.id || el.className}`);
        if (el.closest('.side-right') && r.left < map.right - 1) overlaps.push(`right:${el.id || el.className}`);
      }
      return { count: labels.length, minLabel, overlaps };
    });
    expect(freeze.count).toBeGreaterThanOrEqual(6);
    expect(freeze.minLabel).toBeGreaterThanOrEqual(24);
    expect(freeze.overlaps).toEqual([]);

    // Commit call and check #score-delta does not overlap the map.
    await page.keyboard.press('w');
    await waitPhase(page, 'outcome');
    const deltaClear = await page.evaluate(() => {
      const map = (document.getElementById('map') as Element).getBoundingClientRect();
      const delta = (document.getElementById('score-delta') as Element).getBoundingClientRect();
      return delta.left >= map.right;
    });
    expect(deltaClear).toBe(true);

    // Finish the run via WASD/keys and check result card label floors.
    for (let i = 1; i < 10; i++) {
      await waitPhase(page, 'freeze');
      await page.keyboard.press(i % 2 === 0 ? 'd' : 'a');
      await page.waitForFunction((n) => (window as any).__shotcaller.snapshot().decisions === n, i + 1, { polling: 'raf' });
    }
    await waitPhase(page, 'result');
    const resultSizes = await page.evaluate(() => {
      const px = (sel: string) => parseFloat(getComputedStyle(document.querySelector(sel) as Element).fontSize);
      return {
        of: px('.result-of'),
        dt: px('.result-stats dt'),
        blurb: px('.profile-blurb'),
        help: px('.initials-help'),
        act: px('.act'),
      };
    });
    expect(resultSizes.of).toBeGreaterThanOrEqual(24);
    expect(resultSizes.dt).toBeGreaterThanOrEqual(24);
    expect(resultSizes.blurb).toBeGreaterThanOrEqual(24);
    expect(resultSizes.help).toBeGreaterThanOrEqual(24);
    expect(resultSizes.act).toBeGreaterThanOrEqual(24);

    // Verify initials typing works for W/A/S/D and Backspace steps back one slot.
    await page.waitForTimeout(300);
    await page.keyboard.press('w');
    await page.keyboard.press('s');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('a');
    await page.keyboard.press('d');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'saved');
    expect(await page.textContent('#saved-line')).toMatch(/WAD is number 1/);

    // Verify board.html 3-meter legibility floors on 1920x1080.
    const board = await ctx.newPage();
    watch(board, problems);
    await board.goto(`${BASE}/board.html`);
    await board.waitForSelector('#lb-list .lb-row');
    const boardSizes = await board.evaluate(() => {
      const px = (sel: string) => parseFloat(getComputedStyle(document.querySelector(sel) as Element).fontSize);
      return {
        bestTitle: px('.lb-best-title'),
        bestMeta: px('.lb-best-meta'),
        meta: px('.lb-meta'),
        foot: px('.lb-foot p'),
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    expect(boardSizes.bestTitle).toBeGreaterThanOrEqual(24);
    expect(boardSizes.bestMeta).toBeGreaterThanOrEqual(24);
    expect(boardSizes.meta).toBeGreaterThanOrEqual(24);
    expect(boardSizes.foot).toBeGreaterThanOrEqual(24);
    expect(boardSizes.overflowX).toBe(false);
    expect(problems).toEqual([]);
    await ctx.close();
  });
});
