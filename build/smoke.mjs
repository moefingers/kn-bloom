// build/smoke.mjs — open the built page in headless Chrome and prove it
// starts.
//
// It loads dist/index.html from disk, the way a reader opens the
// downloaded file, and fails unless
//   1. the page's script ran: the Move time read-out, empty in the
//      markup, shows the slider's value;
//   2. the console holds no error, and no exception went uncaught;
//   3. the page asked for nothing beyond itself (data: and blob:
//      addresses stay inside the file).
//
// What it does not see: how the animation looks, the exporter, the
// presentation mode, or anything that goes wrong after the first second
// and a half. A preconnect hint is not a request, so it isn't seen
// either; the build refuses those.
//
// Zero dependencies: Chrome is driven over its DevTools protocol on a
// pipe. It is found through CHROME_PATH, else in the usual places.
// Without one this fails in CI and is skipped elsewhere. Run with
// `pnpm smoke` after `pnpm build`; another file can be named as the
// argument.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = resolve(process.argv[2] ?? join(ROOT, 'dist', 'index.html'));
const START_MS = 15_000; // for the page's script to fill the read-out
const WATCH_MS = 1_500; // then, for late errors and requests
const LIMIT_MS = 90_000; // for the whole run, a slow Chrome start included

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function fail(message) {
  console.error(`[smoke] FAILED: ${message}`);
  process.exitCode = 1;
}

// The usual places Chrome, Chromium or Edge is installed on this system.
function usualPlaces() {
  if (process.platform === 'win32') {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    return ['Google/Chrome', 'Chromium', 'Microsoft/Edge'].flatMap((app) =>
      roots.map((root) => join(root, app, 'Application', app === 'Microsoft/Edge' ? 'msedge.exe' : 'chrome.exe')),
    );
  }
  if (process.platform === 'darwin') {
    return ['Google Chrome', 'Chromium', 'Microsoft Edge'].map((app) => `/Applications/${app}.app/Contents/MacOS/${app}`);
  }
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  return ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap((name) =>
    dirs.map((dir) => join(dir, name)),
  );
}

// Start Chrome with a fresh profile and speak the DevTools protocol to
// it: messages are JSON, each ended by a NUL, on file descriptors 3 and 4.
function launch(chromePath, profile) {
  const args = [
    '--headless=new',
    '--remote-debugging-pipe',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    'about:blank',
  ];
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const [, , stderr, toChrome, fromChrome] = child.stdio;
  const pending = new Map();
  const listeners = [];
  let lastId = 0;
  let output = '';
  let rest = Buffer.alloc(0);

  const exited = new Promise((done) => {
    child.once('error', (err) => done(`could not start: ${err.message}`));
    child.once('exit', (code, signal) => done(`exited (${signal ?? code})`));
  });
  exited.then((why) => {
    for (const { reject } of pending.values()) reject(new Error(`Chrome ${why}\n${output.trim()}`));
    pending.clear();
  });

  stderr.on('data', (chunk) => (output = (output + chunk).slice(-2000)));
  toChrome.on('error', () => {}); // Chrome going away is reported by `exited`
  fromChrome.on('error', () => {});
  fromChrome.on('data', (chunk) => {
    rest = Buffer.concat([rest, chunk]);
    for (let end = rest.indexOf(0); end >= 0; end = rest.indexOf(0)) {
      const message = JSON.parse(rest.subarray(0, end).toString('utf8'));
      rest = rest.subarray(end + 1);
      const call = pending.get(message.id);
      if (!call) {
        for (const listener of listeners) listener(message);
        continue;
      }
      pending.delete(message.id);
      if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`));
      else call.resolve(message.result);
    }
  });

  return {
    child,
    exited,
    listen: (listener) => listeners.push(listener),
    send: (method, params = {}, sessionId) =>
      new Promise((resolve, reject) => {
        const id = ++lastId;
        pending.set(id, { method, resolve, reject });
        toChrome.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
      }),
  };
}

// Load the page and gather what it did.
async function visit(chrome, address) {
  const errors = [];
  const requests = [];
  chrome.listen(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') {
      const e = params.exceptionDetails;
      errors.push(`${e.exception?.description ?? e.text} (line ${e.lineNumber + 1} of the built page)`);
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(params.type)) {
      errors.push(params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      errors.push([params.entry.text, params.entry.url].filter(Boolean).join(' '));
    } else if (method === 'Network.requestWillBeSent' && !/^(?:data|blob):/i.test(params.request.url)) {
      requests.push(params.request.url);
    } else if (method === 'Network.webSocketCreated') {
      requests.push(params.url);
    }
  });

  const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => chrome.send(method, params, sessionId);
  for (const domain of ['Runtime', 'Log', 'Network', 'Page']) await send(`${domain}.enable`);

  const { errorText } = await send('Page.navigate', { url: address });
  if (errorText) throw new Error(`Chrome could not open ${address}: ${errorText}`);

  const expression = `[document.getElementById('moveMs')?.value, document.getElementById('moveMsVal')?.textContent]`;
  const deadline = Date.now() + START_MS;
  let slider;
  let readOut;
  do {
    // An evaluation can land while the page is being swapped in.
    const { result } = await send('Runtime.evaluate', { expression, returnByValue: true }).catch(() => ({}));
    [slider, readOut] = result?.value ?? [];
    if (readOut) break;
    await wait(100);
  } while (Date.now() < deadline && errors.length === 0);
  await wait(WATCH_MS);

  // The first request is the page itself.
  return { slider, readOut, errors, requests: requests.slice(1) };
}

// Report what is wrong with a visit.
function judge({ slider, readOut, errors, requests }) {
  if (!slider || readOut !== `${slider}ms`) {
    fail(
      `the page's script did not run to the end of its set-up: #moveMsVal reads "${readOut ?? ''}", expected "${slider ?? '?'}ms". ` +
        'If an error follows, fix that in index.html; if the control changed its name or format, update build/smoke.mjs',
    );
  }
  if (errors.length) fail(`the console holds ${errors.length} error(s); fix each in index.html:\n  ${errors.join('\n  ')}`);
  if (requests.length) {
    fail(`the page asked for ${requests.length} address(es) outside itself; embed each in index.html, or take it out:\n  ${requests.join('\n  ')}`);
  }
  if (!process.exitCode) console.log(`[smoke] ok — the page runs (move time reads ${readOut}), no console error, no request`);
}

async function main() {
  if (!existsSync(PAGE)) return fail(`${PAGE} does not exist; run \`pnpm build\` first`);

  const named = process.env.CHROME_PATH;
  if (named && !existsSync(named)) return fail(`CHROME_PATH names ${named}, which does not exist; point it at a Chrome executable`);
  const chromePath = named || usualPlaces().find((path) => existsSync(path));
  if (!chromePath) {
    const help = 'no Chrome found; install one, or set CHROME_PATH to its executable';
    if (process.env.CI) return fail(help);
    console.warn(`[smoke] SKIPPED, nothing was tested: ${help}`);
    return;
  }

  const profile = mkdtempSync(join(tmpdir(), 'kn-bloom-smoke-'));
  const chrome = launch(chromePath, profile);
  const limit = setTimeout(() => chrome.child.kill('SIGKILL'), LIMIT_MS);
  try {
    judge(await visit(chrome, pathToFileURL(PAGE).href));
  } catch (err) {
    fail(`${err.message}\n(the browser was ${chromePath})`);
  } finally {
    chrome.send('Browser.close').catch(() => {});
    const patience = setTimeout(() => chrome.child.kill('SIGKILL'), 5_000);
    await chrome.exited;
    clearTimeout(patience);
    clearTimeout(limit);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // A leftover profile in the temporary folder is no reason to fail.
    }
  }
}

await main();
