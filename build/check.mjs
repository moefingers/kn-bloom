// build/check.mjs — prove every inline <script> in index.html parses,
// that the lap it works out is the right one, that links keep their look,
// and that the SVG files it saves or a server answers with are harmless and right.
//
// The app is a few classic (non-module) scripts inside one HTML file: the
// lap, the links, the figure as SVG, and the page around them. No compiler
// stands in front of them, so a typo would ship as a blank stage. This is
// the pre-commit and CI gate: a syntax error, a wrong lap, a broken link or
// a wrong file fails the commit.
//
// What this proves: the JavaScript parses, a module script as a module;
// <script id="lap"> puts every point where lap-reference.mjs does
// (lap-test.mjs); <script id="link"> reads and writes looks as text
// (link-test.mjs); and <script id="figure"> writes files that hold the
// figure and nothing else (svg-test.mjs), the same ones build/served-svg.mjs
// serves by address (served-test.mjs). What it does not prove: that the
// page around them runs. A misspelt name or a missing element id passes here; `pnpm smoke` runs
// the built page, and how it looks is settled in a browser (README,
// "Verification").
//
// Run with `pnpm check`, which reads the working file. `--staged` reads
// index.html as git has it staged; the pre-commit hook passes it.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { testLap } from './lap-test.mjs';
import { testLink } from './link-test.mjs';
import { testServed } from './served-test.mjs';
import { testSvg } from './svg-test.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(ROOT, 'index.html');
const STAGED = process.argv.includes('--staged');
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

// The document to check: the staged one, or the working file.
function readSource() {
  if (!STAGED) return readFileSync(SOURCE, 'utf8');
  try {
    return execFileSync('git', ['show', ':./index.html'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    console.error('[check] FAILED: git has no staged index.html to read; stage it with `git add index.html`');
    process.exit(1);
  }
}

// 1-based line number of a character offset.
function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

// Every <script> element that carries its own body (no src=), with the
// line its body starts on.
function inlineScripts(html) {
  return [...html.matchAll(SCRIPT_RE)]
    .filter((m) => !/\bsrc=/i.test(m[1]))
    .map((m) => ({
      module: /type\s*=\s*["']?module/i.test(m[1]),
      id: m[1].match(/\bid\s*=\s*["']?([\w-]+)/i)?.[1],
      body: m[2],
      line: lineOf(html, m.index + m[0].indexOf('>') + 1),
    }));
}

// What is wrong with a classic script body, or null when it parses.
// lineOffset makes the error's line number match index.html.
function classicError(body, lineOffset) {
  try {
    new Script(body, { filename: 'index.html', lineOffset });
    return null;
  } catch (err) {
    return err.stack ?? err.message;
  }
}

// The same for a module script. node:vm parses modules only behind a
// flag, so a second Node reads it from stdin and checks it without
// running it. Leading blank lines keep the line numbers.
function moduleError(body, lineOffset) {
  const run = spawnSync(process.execPath, ['--check', '--input-type=module', '-'], {
    input: '\n'.repeat(lineOffset) + body,
    encoding: 'utf8',
  });
  if (run.status === 0) return null;
  return (run.stderr || String(run.error ?? 'the module check did not finish')).trim().replaceAll('[stdin]', 'index.html');
}

const html = readSource();
const scripts = inlineScripts(html);
if (scripts.length === 0) {
  console.error('[check] FAILED: index.html has no inline <script>; nothing to check (did the app move?)');
  process.exit(1);
}

let failed = 0;
for (const s of scripts) {
  const err = (s.module ? moduleError : classicError)(s.body, s.line - 1);
  if (err) {
    failed += 1;
    console.error(`[check] ${err.split('\n').slice(0, 5).join('\n')}`);
  }
}

if (failed) {
  console.error(`[check] FAILED: ${failed} of ${scripts.length} inline script(s) do not parse; fix the line named above`);
  process.exit(1);
}

const proved = [`${scripts.length} inline script(s) parse`];
for (const [id, test, file] of [['lap', testLap, 'lap-test'], ['link', testLink, 'link-test'], ['figure', testSvg, 'svg-test']]) {
  const script = scripts.find((s) => s.id === id);
  if (!script) {
    console.error(`[check] FAILED: index.html has no <script id="${id}">, which build/${file}.mjs tests; give its script that id back`);
    process.exit(1);
  }
  const { error, summary } = test(script.body, script.line - 1, html);
  if (error) {
    console.error(`[check] FAILED: ${error}`);
    process.exit(1);
  }
  proved.push(summary);
}
const served = testServed(html);
if (served.error) {
  console.error(`[check] FAILED: ${served.error}`);
  process.exit(1);
}
proved.push(served.summary);
console.log(`[check] ok — ${proved.join('; ')}${STAGED ? ' (staged index.html)' : ''}`);
