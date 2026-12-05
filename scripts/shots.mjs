// Screenshots of every booth state at 1920x1080, 1280x800 and 390x844.
//   node scripts/shots.mjs [baseUrl] [outDir]
// States: attract, freeze, outcome (with coach's note), result card, board.html with entries.
// Prints console errors/warnings per page; exits 1 if any were seen.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const base = (process.argv[2] ?? 'http://localhost:5191').replace(/\/$/, '');
const out = process.argv[3] ?? 'shots';
mkdirSync(out, { recursive: true });

const SIZES = [
  [1920, 1080],
  [1280, 800],
  [390, 844],
];
const problems = [];

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${label} console.${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${label} HTTP ${r.status()} ${r.url()}`);
  });
}

async function overflow(page, label) {
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  if (m.sw > m.cw) problems.push(`${label} horizontal overflow ${m.sw} > ${m.cw}`);
}

const phase = (page, p, timeout = 30000) =>
  page.waitForFunction((want) => document.body.dataset.phase === want, p, { timeout, polling: 'raf' });

for (const [w, h] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const tag = `${w}x${h}`;
  watch(page, tag);

  // Attract
  await page.goto(`${base}/index.html?seed=shots&debug=1`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(3200);
  await page.screenshot({ path: path.join(out, `${tag}-1-attract.png`) });
  await overflow(page, `${tag} attract`);

  // Freeze (real speed)
  await page.keyboard.press('1');
  await phase(page, 'freeze');
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, `${tag}-2-freeze.png`) });
  await overflow(page, `${tag} freeze`);

  // Outcome with note fully written
  await page.keyboard.press('2');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${tag}-3-outcome.png`) });

  // Result: replay quickly with an in-page caller
  await page.goto(`${base}/index.html?seed=shots&fast=6`, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    let n = 0;
    const keys = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
    new MutationObserver(() => {
      if (document.body.dataset.phase === 'freeze') {
        const code = keys[n++ % 4];
        window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.slice(-1) }));
      }
    }).observe(document.body, { attributes: true, attributeFilter: ['data-phase'] });
  });
  await page.keyboard.press('1');
  await phase(page, 'result', 60000);
  await page.waitForTimeout(1200); // past the post-result input guard even on a slow frame
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await page.screenshot({ path: path.join(out, `${tag}-4-result.png`) });
  await overflow(page, `${tag} result`);
  await page.keyboard.press('Enter');
  await phase(page, 'saved');
  await page.screenshot({ path: path.join(out, `${tag}-4b-saved.png`) });

  // board.html with a few entries
  await page.evaluate(() => {
    const day = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
    const list = JSON.parse(localStorage.getItem('shotcaller.v1.entries') || '[]');
    const names = ['ACE', 'SKY', 'JRB', 'MAX', 'NYC', 'KAI', 'LUX', 'ZED', 'BOB'];
    const arch = ['Strategist', 'Aggressor', 'Anchor', 'Gambler'];
    names.forEach((initials, i) =>
      list.push({ id: `seed-${i}`, initials, score: 1320 - i * 117, accuracy: 0.9 - i * 0.08, avgMs: 900 + i * 90,
        archetype: arch[i % 4], day, at: Date.now() - i * 1000 }),
    );
    list.push({ id: 'old', initials: 'OLD', score: 1452, accuracy: 1, avgMs: 600, archetype: 'Strategist', day: '2026-12-01', at: 1 });
    localStorage.setItem('shotcaller.v1.entries', JSON.stringify(list));
  });
  const board = await ctx.newPage();
  watch(board, `${tag} board`);
  await board.goto(`${base}/board.html`, { waitUntil: 'networkidle' });
  await board.waitForTimeout(800);
  await board.screenshot({ path: path.join(out, `${tag}-5-board.png`) });
  await overflow(board, `${tag} board`);
  await ctx.close();
}

// Extra 1080p states: countdown, a FAKE outcome (green smokes), a timeout (flag down, NO CALL).
{
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  const tag = '1920x1080';
  watch(page, `${tag} extra`);
  await page.goto(`${base}/index.html?seed=shots&debug=1`, { waitUntil: 'networkidle' });
  await phase(page, 'attract');
  await page.waitForTimeout(2000);
  await page.keyboard.press('1');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, `${tag}-6-countdown.png`) });
  await phase(page, 'freeze');
  await page.keyboard.press('4');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${tag}-7-fake-outcome.png`) });
  await phase(page, 'move');
  await phase(page, 'outcome', 20000); // no input: the window runs out
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${tag}-8-timeout.png`) });
  // A FAKE in a round where the team holds smokes: the green marker circles.
  for (let i = 2; i < 10; i++) {
    await phase(page, 'freeze', 20000);
    const smokes = await page.textContent('#smoke-label');
    if (smokes && !smokes.startsWith('0')) {
      await page.keyboard.press('4');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(out, `${tag}-9-fake-smokes.png`) });
      break;
    }
    await page.keyboard.press('1');
  }
  await ctx.close();
}

await browser.close();
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`ok: shots in ${out}`);
