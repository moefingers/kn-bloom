// build/smoke.mjs — open the built page in headless Chrome and prove it
// starts.
//
// It loads dist/index.html from disk, the way a reader opens the
// downloaded file, and fails unless
//   1. the page's script ran: the Move time read-out, empty in the
//      markup, shows the slider's value;
//   2. the console holds no error, and no exception went uncaught;
//   3. the page asked for nothing beyond itself (data: and blob:
//      addresses stay inside the file);
//   4. each Save button makes a file: pressed, it hands the browser a
//      download, and the status line says "Saved" with that file's name;
//      the copy button leaves lap.svg's address there;
//   5. the GPU renderer draws what the 2D canvas does: paused, the stage is
//      pictured with the switch on and off, and the two hardly differ.
//      Where Chrome has no WebGL2 at all, the page must say so instead.
//
// What it does not see: whether the animation looks right, what a saved file
// holds, the WebP exporter, the presentation mode, or anything that goes
// wrong more than a second and a half after the last press. A preconnect
// hint is not a request, so it isn't seen either; the build refuses
// those.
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
const SAVE_MS = 5_000; // for a pressed Save button to make its file
const WATCH_MS = 1_500; // then, for late errors and requests
const LIMIT_MS = 90_000; // for the whole run, a slow Chrome start included
const SAVES = ['saveMoving', 'saveStill', 'savePng']; // the Save buttons, by id
const GPU_APART = 0.35; // how far the two renderers' pictures may be apart, a mean of 255: they are at 0.1, and at 0.55 without the chords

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
    '--enable-unsafe-swiftshader', // WebGL in software where there is no graphics card, as in CI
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

// Load the page and gather what it did. What it saves goes into folder.
async function visit(chrome, address, folder) {
  const errors = [];
  const requests = [];
  const downloads = [];
  chrome.listen(({ method, params }) => {
    if (method === 'Browser.downloadWillBegin') {
      downloads.push(params.suggestedFilename);
    } else if (method === 'Runtime.exceptionThrown') {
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
  await chrome.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: folder, eventsEnabled: true });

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

  // Press each Save button as a person would, and wait for its file and its word.
  const saves = [];
  for (const id of readOut ? SAVES : []) {
    const before = downloads.length;
    const press = `document.getElementById(${JSON.stringify(id)})?.click()`;
    await send('Runtime.evaluate', { expression: press, userGesture: true }).catch(() => {});
    const until = Date.now() + SAVE_MS;
    let said = '';
    do {
      await wait(100);
      const reading = { expression: `document.getElementById('expStatus')?.textContent`, returnByValue: true };
      const { result } = await send('Runtime.evaluate', reading).catch(() => ({}));
      said = result?.value ?? '';
    } while (Date.now() < until && !(downloads.length > before && said.includes(downloads[before])));
    saves.push({ id, said, file: downloads[before] });
  }
  // Then the copy button. Chrome may refuse a page it runs unseen the clipboard; the address is said either way.
  let copied = null;
  if (readOut) {
    await send('Runtime.evaluate', { expression: "document.getElementById('copyMoving')?.click()", userGesture: true }).catch(() => {});
    await wait(300);
    const { result } = await send('Runtime.evaluate', { expression: "document.getElementById('expStatus')?.textContent", returnByValue: true }).catch(() => ({}));
    copied = result?.value ?? '';
  }
  const gpu = readOut ? await compareRenderers(send) : null;
  await wait(WATCH_MS);

  // The first request is the page itself.
  return { slider, readOut, saves, copied, gpu, errors, requests: requests.slice(1) };
}

// Pause, picture the stage as each renderer draws it, and let the page compare the two.
async function compareRenderers(send) {
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(`comparing the renderers: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  };
  // The usual look at a moment with chords; then two frames, for the drawing to be on the screen.
  const settle = 'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))';
  const clip = await run(`(async () => {
    while (!/[4-7]-points/.test(document.getElementById('expStatus').textContent)) {
      document.getElementById('saveStill').click();
      await new Promise((done) => setTimeout(done, 100));
    }
    document.getElementById('playBtn').click();
    await ${settle};
    const { x, y, width, height } = document.getElementById('stage').getBoundingClientRect();
    return { x, y, width, height, scale: 1 };
  })()`);
  const picture = async () => (await send('Page.captureScreenshot', { format: 'png', clip })).data;
  const none = await run("!document.getElementById('gpuNone').hidden");
  const byGpu = await picture();
  await run(`(async () => { document.getElementById('gpu').click(); await ${settle}; })()`);
  const webgl2 = await run("!!document.createElement('canvas').getContext('webgl2')");
  const apart = await run(`(async () => {
    const [a, b] = await Promise.all(${JSON.stringify([await picture(), byGpu])}.map(async (data) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const g = canvas.getContext('2d');
      g.drawImage(image, 0, 0);
      return g.getImageData(0, 0, canvas.width, canvas.height).data;
    }));
    let sum = 0, lit = 0;
    for (let i = 0; i < a.length; i++) { sum += Math.abs(a[i] - b[i]); if (i % 4 !== 3 && b[i] > 100) lit++; }
    return { mean: sum / a.length, lit };
  })()`);
  return { none, webgl2, ...apart };
}

// Report what is wrong with a visit.
function judge({ slider, readOut, saves, copied, gpu, errors, requests }) {
  if (!slider || readOut !== `${slider}ms`) {
    fail(
      `the page's script did not run to the end of its set-up: #moveMsVal reads "${readOut ?? ''}", expected "${slider ?? '?'}ms". ` +
        'If an error follows, fix that in index.html; if the control changed its name or format, update build/smoke.mjs',
    );
  }
  for (const { id, said, file } of saves) {
    if (file && said.startsWith('Saved ') && said.includes(file)) continue;
    fail(
      `pressing #${id} ${file ? `handed the browser ${file}, but the status line reads "${said}"` : `made no file (the status line reads "${said}")`}. ` +
        'Look at its click handler in index.html: it must reach download() and setStatus(). ' +
        'A second function of the same name in the same scope silently replaces the first; if the button changed its id, update SAVES in build/smoke.mjs',
    );
  }
  if (copied !== null && !/^(Copied|Not copied: .*) https:\/\/\S+\/lap\.svg$/.test(copied)) {
    fail(`pressing #copyMoving left the status line at "${copied}", which should end with the address of the usual look's lap.svg. Look at its click handler in index.html`);
  }
  if (gpu && gpu.none === gpu.webgl2) {
    fail(
      gpu.webgl2
        ? 'the GPU renderer says it is not available, though this Chrome has WebGL2. A shader may not build: call Gpu.on(canvas) in the console, and fix <script id="gpu-figure"> in index.html'
        : 'this Chrome has no WebGL2, and the page does not say so: startGpu() in index.html must show #gpuNone',
    );
  } else if (gpu && (gpu.mean > GPU_APART || gpu.lit < 100)) {
    fail(`the two renderers draw different pictures (${gpu.mean.toFixed(2)} of 255 apart on average, at most ${GPU_APART}; ${gpu.lit} bright values). What draw() paints, <script id="gpu-figure"> must paint too`);
  }
  if (errors.length) fail(`the console holds ${errors.length} error(s); fix each in index.html:\n  ${errors.join('\n  ')}`);
  if (requests.length) {
    fail(`the page asked for ${requests.length} address(es) outside itself; embed each in index.html, or take it out:\n  ${requests.join('\n  ')}`);
  }
  if (!process.exitCode) {
    console.log(`[smoke] ok — the page runs (move time reads ${readOut}), its ${saves.length} Save buttons each made a file, the copy button names the address, ${gpu.webgl2 ? `the GPU renderer draws the same picture (${gpu.mean.toFixed(2)} of 255 apart)` : 'the GPU renderer says it has no WebGL2'}, no console error, no request`);
  }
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
    judge(await visit(chrome, pathToFileURL(PAGE).href, profile));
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
