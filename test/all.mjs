// Runs every test at the same time, each in a browser of its own, and prints
// what each said.
//   node test/all.mjs [name]   (a part of a name, e.g. refresh, runs only those)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const runs = [
  ...['e2e', 'refresh', 'mobile'].flatMap((t) => [[t, 'new'], [t, 'old']]),
  ['ocr'],
].filter(([t]) => t.includes(process.argv[2] || ''));

const codes = await Promise.all(runs.map(([t, ...args]) => new Promise((done) => {
  let out = '';
  const p = spawn(process.execPath, [path.join(dir, `${t}.mjs`), ...args], { timeout: 120_000 });
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => {
    console.log(`=== ${[t, ...args].join(' ')}: ${code === 0 ? 'ok' : 'FAILED'}\n${out}`);
    done(code);
  });
})));
process.exit(codes.every((c) => c === 0) ? 0 : 1);
