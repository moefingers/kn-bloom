// build/serve.mjs — serve the repo root over HTTP for development.
//
// The app runs straight from file:// too. This exists for DevTools
// workflows that want an http origin (device emulation, the Network
// panel), for a stable URL, and to answer /lap.svg as the host does. No caching, no dependencies. It answers
// this machine only (127.0.0.1), and never serves .git or any other
// dot-file or dot-folder. Run with `pnpm dev`; PORT overrides the
// default 5173.

import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { svgServer } from './served-svg.mjs';

const ROOT = realpathSync.native(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 5173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

// Whether a resolved path is under ROOT with no dot-name on the way.
function isPublic(file) {
  const path = relative(ROOT, file);
  return !isAbsolute(path) && !path.split(sep).some((part) => part.startsWith('.'));
}

// The path a request URL names, or null when the URL is malformed.
function pathOf(url) {
  try {
    return decodeURIComponent(new URL(url, `http://${HOST}`).pathname);
  } catch {
    return null;
  }
}

// Map a path to a file; null for one that is missing or not public. A
// directory resolves to its index.html. The real path is what gets
// judged, so neither a link nor a Windows short name (GIT~1) leads
// around isPublic.
async function fileFor(path) {
  try {
    let file = resolve(ROOT, `.${path}`);
    if (!isPublic(file)) return null;
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    file = await realpath(file);
    return isPublic(file) ? file : null;
  } catch {
    return null;
  }
}

// The status, type and body that answer a request URL.
async function answer(url) {
  const path = pathOf(url);
  if (path === null) return [400, TYPES['.txt'], 'bad request'];
  if (path === '/lap.svg') {
    const { status, headers, body } = svgServer(await readFile(resolve(ROOT, 'index.html'), 'utf8'))(new URL(url, `http://${HOST}`).search);
    return [status, headers['Content-Type'], body, headers];
  }
  const file = await fileFor(path);
  const body = file && (await readFile(file).catch(() => null));
  if (!body) return [404, TYPES['.txt'], 'not found'];
  return [200, TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', body];
}

createServer(async (req, res) => {
  const [status, type, body, headers] = await answer(req.url ?? '/');
  res.writeHead(status, { ...headers, 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
}).listen(PORT, HOST, () => console.log(`[dev] serving ${ROOT} at http://${HOST}:${PORT}/`));
