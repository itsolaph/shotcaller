// Start the Vite dev server detached on port 5191 and record its PID.
// Stop it with: kill $(cat /tmp/shotcaller-dev.pid)
import { spawn } from 'node:child_process';
import { openSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const log = openSync('/tmp/shotcaller-dev.log', 'a');
const child = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', '5191'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', log, log],
});
writeFileSync('/tmp/shotcaller-dev.pid', String(child.pid));
child.unref();
console.log(`vite dev server pid ${child.pid} on http://localhost:5191`);
