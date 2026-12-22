// The tests' web server: Image Diff as built for the tests (tests/.cache/app), the test review set at /diff-sets/, and
// diff.js as it is in the repo at /src/diff.js (the unit tests import it straight into a page). Files are read on each
// request, so it can start before the build has finished. Usage: node support/server.mjs <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const APP = path.resolve(HERE, '..', '.cache', 'app');
const SETS = path.resolve(HERE, '..', '.cache', 'diff-sets');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain' };
const port = Number(process.argv[2] || 4297);

const fileFor = (url) => {
  const p = decodeURIComponent(url.split('?')[0]);
  if (p === '/src/diff.js') return path.join(ROOT, 'apps', 'image-diff', 'diff.js');
  if (p.startsWith('/diff-sets/')) return path.join(SETS, p.slice('/diff-sets/'.length));
  return path.join(APP, p === '/' ? 'index.html' : p.slice(1));
};

http.createServer((req, res) => {
  if (req.url === '/ready') { res.end('ok'); return; }
  if (req.url === '/favicon.ico') { res.statusCode = 204; res.end(); return; } // a real browser window asks for one
  const file = fileFor(req.url);
  const inside = [ROOT, APP, SETS].some((d) => file.startsWith(d + path.sep));
  if (!inside || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    console.error(`404 ${req.url}`); // shown with the test that asked, so an error on the page can be traced
    res.statusCode = 404; res.end('not found'); return;
  }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`tests' server on http://127.0.0.1:${port}/`));
