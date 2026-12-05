// Build, serve the static dist/ with `vite preview`, run the Playwright e2e specs, stop the server.
//   node scripts/e2e.mjs [--no-build] [vitest filter...]
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const noBuild = args.includes('--no-build');
const filters = args.filter((a) => a !== '--no-build');
const PORT = 4191;
const PID_FILE = '/tmp/shotcaller-preview.pid';
const node = process.execPath;
const bin = (p) => path.join(root, 'node_modules', p);

if (!noBuild) {
  const b = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (b.status !== 0) process.exit(b.status ?? 1);
}

const preview = spawn(node, [bin('vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
writeFileSync(PID_FILE, String(preview.pid));
preview.stderr.on('data', (d) => process.stderr.write(d));

async function waitForServer(url, ms = 20000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`preview server did not start on ${url}`);
}

let code = 1;
try {
  await waitForServer(`http://localhost:${PORT}/index.html`);
  const run = spawnSync(node, [bin('vitest/vitest.mjs'), 'run', '--config', 'vitest.e2e.config.ts', ...filters], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, E2E_BASE: `http://localhost:${PORT}` },
  });
  code = run.status ?? 1;
} finally {
  preview.kill();
  rmSync(PID_FILE, { force: true });
}
process.exit(code);
