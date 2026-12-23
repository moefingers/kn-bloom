// build/build.mjs — emit dist/index.html: the app with every remote
// dependency embedded, so one file runs offline from anywhere.
//
// The source index.html has exactly one network dependency: two font
// families from Google Fonts. This script fetches that stylesheet at
// build time, keeps the subsets the app actually uses, embeds each
// woff2 as a data: URI beside the fonts' licence (OFL.txt), drops the
// now-pointless preconnect hints, and writes the result as
// dist/index.html. It refuses to write a file whose fonts are not all
// embedded, or whose markup or CSS still names a remote resource: an
// artifact that quietly phones home is not the artifact this project
// promises.
//
// Zero dependencies: Node 22+ (global fetch; node:zlib for the gzip
// size report). Run with `pnpm build`.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(ROOT, 'index.html');
const FONT_LICENSE = resolve(ROOT, 'build', 'OFL.txt');
const DIST_DIR = resolve(ROOT, 'dist');
const DIST = resolve(DIST_DIR, 'index.html');

// The app's text is ASCII plus a few symbols the latin subset covers
// (° ↑ ↓). The glyphs outside it (● ✕ →) come from the system font in
// the source too, so leaving out the other subsets changes nothing
// visible and cuts the embedded font payload to roughly a quarter.
const KEEP_SUBSETS = ['latin'];

// Google Fonts serves different CSS per user-agent. A modern Chrome UA
// gets woff2 — the smallest format every current browser reads.
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const FONT_LINK_RE = /<link\s[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2?\?[^"]+)"[^>]*>/;
const PRECONNECT_RE = /[ \t]*<link\s[^>]*rel="preconnect"[^>]*>\r?\n?/g;
const FONT_FILE_RE = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g;
const SUBSET_MARK_RE = /^\/\*\s*([\w-]+)\s*\*\//;

// An address that leaves the file: http(s), ws(s), or protocol-relative
// (//host; a browser reads a backslash there as a slash).
const REMOTE_RE = /^(?:(?:https?|wss?):|[\\/]{2})/i;

// One start tag at the current position, stepping over quoted values so
// a ">" inside one doesn't end the tag early.
const TAG_RE = /<([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/iy;

// The attributes a page loads from, with a value in double quotes, in
// single quotes or bare. The "." keeps a script's own `link.href = …` out.
const LOADING_ATTR_RE =
  /(?<![\w:.-])((?:xlink:)?href|src|srcset|imagesrcset|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

// CSS addresses: url(...) and @import, quoted or bare.
const CSS_REF_RE = /(url\(|@import)\s*["']?\s*((?:(?:https?|wss?):|[\\/]{2})[^\s"');]*)/gi;

const log = (msg) => console.log(`[build] ${msg}`);
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

// Read the source document from the repo root.
function readSource() {
  return readFileSync(SOURCE, 'utf8');
}

// Fetch a URL as text, sending the given user-agent.
async function fetchText(url, userAgent) {
  const res = await fetch(url, { headers: { 'User-Agent': userAgent } });
  if (!res.ok) throw new Error(`fetch failed: ${url} (${res.status})`);
  return res.text();
}

// Fetch a URL as bytes.
async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch failed: ${url} (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

// Keep only the @font-face blocks whose "/* subset */" marker is
// allowlisted. Google emits one marker per block; unmarked text (none
// today) passes through untouched. Fail safe: a stylesheet with no
// markers at all is kept whole, with a warning, never emptied.
function keepSubsets(css, subsets) {
  const chunks = css.split(/(?=\/\*\s*[\w-]+\s*\*\/)/);
  const marked = chunks.filter((c) => SUBSET_MARK_RE.test(c));
  if (marked.length === 0) {
    console.warn('[build] font CSS has no subset markers; keeping every @font-face');
    return css;
  }
  const kept = chunks.filter((c) => {
    const m = c.match(SUBSET_MARK_RE);
    return !m || subsets.includes(m[1]);
  });
  if (!kept.some((c) => SUBSET_MARK_RE.test(c))) {
    throw new Error(`font CSS has no @font-face for subsets [${subsets.join(', ')}]`);
  }
  return kept.join('');
}

// Merge @font-face blocks that are identical except for font-weight into
// one block with a weight range. Google emits one block per requested
// weight even when a variable font serves them all from the same file,
// which would otherwise embed that file once per weight.
function mergeVariableWeights(css) {
  const WEIGHT_RE = /font-weight:\s*(\d+)(?:\s+(\d+))?;/;
  const groups = new Map();
  const out = [];
  for (const chunk of css.split(/(?=\/\*\s*[\w-]+\s*\*\/)/)) {
    const m = chunk.match(WEIGHT_RE);
    if (!m) {
      out.push({ text: chunk });
      continue;
    }
    const key = chunk.replace(WEIGHT_RE, 'font-weight:@;');
    const lo = Number(m[1]);
    const hi = Number(m[2] ?? m[1]);
    const seen = groups.get(key);
    if (seen) {
      seen.lo = Math.min(seen.lo, lo);
      seen.hi = Math.max(seen.hi, hi);
      seen.merged += 1;
      continue;
    }
    const entry = { key, lo, hi, merged: 0 };
    groups.set(key, entry);
    out.push(entry);
  }
  const merged = out.reduce((n, e) => n + (e.merged ?? 0), 0);
  if (merged) log(`merged ${merged} duplicate variable-font @font-face block(s) into weight ranges`);
  return out
    .map((e) =>
      e.text ?? e.key.replace('font-weight:@;', e.lo === e.hi ? `font-weight: ${e.lo};` : `font-weight: ${e.lo} ${e.hi};`),
    )
    .join('');
}

// Replace every gstatic woff2 url() with a data: URI of its bytes. Fail
// when there is none, or when an address of any other shape is left: the
// page would silently fall back to system fonts, or load one remotely.
async function inlineFontFiles(css) {
  const urls = [...new Set([...css.matchAll(FONT_FILE_RE)].map((m) => m[1]))];
  let bytes = 0;
  const data = new Map(
    await Promise.all(
      urls.map(async (u) => {
        const raw = await fetchBytes(u);
        bytes += raw.length;
        return [u, `data:font/woff2;base64,${Buffer.from(raw).toString('base64')}`];
      }),
    ),
  );
  const embedded = css.replace(FONT_FILE_RE, (_, u) => `url(${data.get(u)})`);
  const left = embedded.match(/url\((?!data:)[^)]*\)?/i);
  if (left) {
    throw new Error(`the font CSS still points at ${left[0]}, which was not embedded; teach FONT_FILE_RE in build/build.mjs its shape`);
  }
  if (urls.length === 0) {
    throw new Error("the fonts' stylesheet names no font file, so nothing was embedded; open the fonts <link> of index.html in a browser to see what it answers");
  }
  return { css: embedded, files: urls.length, bytes };
}

// The fonts' copyright notices and licence, as a comment: the built file
// is a copy of the fonts too, and their licence travels with each copy.
function fontLicenseComment() {
  return `<!--\nFonts embedded in this file:\n\n${readFileSync(FONT_LICENSE, 'utf8').trimEnd()}\n-->\n`;
}

// Replace the Google Fonts <link> with an inline <style> whose fonts
// are embedded, under their licence. "</style" inside the CSS would end
// the element, so its slash is escaped.
async function embedFonts(html) {
  const m = html.match(FONT_LINK_RE);
  if (!m) throw new Error('index.html has no Google Fonts <link>; nothing to embed');
  const css = mergeVariableWeights(keepSubsets(await fetchText(m[1], CHROME_UA), KEEP_SUBSETS));
  const { css: embedded, files, bytes } = await inlineFontFiles(css);
  log(`embedded ${files} font file(s), ${kb(bytes)} of woff2 (subsets: ${KEEP_SUBSETS.join(', ')})`);
  return html.replace(m[0], () => `${fontLicenseComment()}<style>${embedded.replace(/<\/(style)/gi, '<\\/$1')}</style>`);
}

// Remove <link rel="preconnect"> hints; they only make sense while the
// fonts are remote.
function stripPreconnects(html) {
  return html.replace(PRECONNECT_RE, '');
}

// The addresses in one attribute value. srcset holds several, each
// followed by an optional size.
function addressesIn(attr, value) {
  if (attr.endsWith('srcset')) return value.trim().split(/\s+/).map((u) => u.replace(/^,+/, ''));
  return [value.replace(/[\t\r\n]/g, '').trim()];
}

// Every remote address the document would load from, as { index, where,
// address }. It covers href, src, srcset, poster and data attributes on
// every tag, and url() and @import in CSS, whether quoted or not. An
// <a href> is left out, and so is <link rel="canonical">: a link the reader
// may click and the page's own address are not dependencies.
// It does not read JavaScript: a fetch() or a script-built address gets
// past it, and `pnpm smoke` is what watches the page's real requests.
function remoteRefs(html) {
  const refs = [];
  // Each "<" is tried on its own, so a stray quote in a script can't
  // hide the tags after it.
  for (const { index } of html.matchAll(/<(?=[a-z])/gi)) {
    TAG_RE.lastIndex = index;
    const tag = TAG_RE.exec(html);
    if (!tag || /^(?:a|area)$/i.test(tag[1]) || (/^link$/i.test(tag[1]) && /\srel="canonical"/i.test(tag[2]))) continue;
    for (const [, name, double, single, bare] of tag[2].matchAll(LOADING_ATTR_RE)) {
      const attr = name.toLowerCase();
      const address = addressesIn(attr, double ?? single ?? bare).find((u) => REMOTE_RE.test(u));
      if (address) refs.push({ index, where: `<${tag[1]} ${attr}>`, address });
    }
  }
  for (const m of html.matchAll(CSS_REF_RE)) {
    refs.push({ index: m.index, where: m[1].startsWith('@') ? '@import' : 'url()', address: m[2] });
  }
  return refs;
}

// Fail if the document still references a remote resource at load time.
function assertOffline(html) {
  const refs = remoteRefs(html);
  if (refs.length) {
    const list = refs.map((r) => `\n  ${r.where} ${r.address} (line ${html.slice(0, r.index).split('\n').length} of the built page)`);
    throw new Error(`the built page would still load from the network; embed each as a data: URI, or take it out of index.html:${list.join('')}`);
  }
  return html;
}

// Write dist/index.html and report its size.
function writeDist(html) {
  mkdirSync(DIST_DIR, { recursive: true });
  writeFileSync(DIST, html);
  const raw = Buffer.byteLength(html);
  log(`wrote dist/index.html — ${kb(raw)} raw / ${kb(gzipSync(html).length)} gzipped`);
}

try {
  writeDist(assertOffline(stripPreconnects(await embedFonts(readSource()))));
} catch (err) {
  console.error(`[build] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
