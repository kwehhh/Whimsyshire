// Before the tests: Image Diff built from this checkout into tests/.cache/app (the repo's own webpack, its output
// path moved there so dist/ is left alone), and the test review set made. SKIP_BUILD=1 keeps the last build.
// Node 18+ needs OpenSSL's legacy provider for this webpack (the same bytes as Node 16's build).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeSet, CACHE } from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export default function setup() {
  const app = path.join(CACHE, 'app');
  if (!(process.env.SKIP_BUILD && fs.existsSync(path.join(app, 'bundle.js')))) {
    const started = Date.now();
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'webpack-cli', 'bin', 'cli.js'), '--mode=production', '--output-path', app], {
      cwd: ROOT,
      env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, '--openssl-legacy-provider'].filter(Boolean).join(' ') },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    console.log(`Image Diff built for the tests in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
  makeSet();
}
