// build/link-test.mjs — hold the page's Link (the <script id="link"> of
// index.html) to its promises. `pnpm check` runs it.
//
//   1. An address gives the settings it names, and the page's defaults for
//      the rest.
//   2. Each number's range and step are its slider's.
//   3. A look written as an address reads back as the same look.
//      Its seam is the one in use, whatever the settings keep.
//   4. Whatever the text, the look it gives is one the controls could make.
//
// What it does not prove: what the page does with a look or with the
// address bar. That is seen in a browser.

import { Script } from 'node:vm';

const EASINGS = ['inout', 'linear', 'in', 'out', 'overshoot', 'elastic'];
const PERCENT = ['lineAlpha', 'ringAlpha'];

const PAGE = 'https://example.org/';

// Queries, and what each changes from the page's defaults.
const LINKS = [
  ['?maxN=7', {}],
  ['?maxN=12&easing=linear', { maxN: 12, easing: 'linear' }],
  ['?minN=3&maxN=9&seamN=5&seamDir=down&reverse=0&loop=1', { minN: 3, maxN: 9, seamN: 5, seamDir: -1, reverse: false, loop: true }],
  ['?multiOn=0&lineColor=ff8a3d&dotColor=fff0d8&bg=140a07&lineAlpha=90&ringAlpha=0', { multiOn: false, lineColor: '#ff8a3d', dotColor: '#fff0d8', bg: '#140a07', lineAlpha: 0.9, ringAlpha: 0 }],
  ['?lineW=0.5&elasticAmp=1.8&baseHue=200&view=stage', { lineW: 0.5, elasticAmp: 1.8, baseHue: 200 }, 'stage'],
  ['?view=stage', {}, 'stage'],
  ['maxN%3D12%26easing%3Dlinear', { maxN: 12, easing: 'linear' }], // escaped by an app on the way
  ['?from=somewhere&maxN=12', { maxN: 12 }],
  ['?bg=%23140A07', { bg: '#140a07' }],
  ['?maxN=3&maxN=5', { maxN: 5 }],
  ['?minN=9&maxN=4', { minN: 4, maxN: 4 }],
  ['?maxN=5&seamN=18', { maxN: 5, seamN: 5 }],
];

// Settings that hold a seam the range leaves out, or a direction an end leaves no choice of, and
// the query that says what is in use.
const IN_USE = [
  [{ maxN: 5, seamN: 18 }, '?maxN=5&seamN=5'],
  [{ maxN: 5, seamN: 18, seamDir: -1 }, '?maxN=5&seamN=5'],
  [{ maxN: 20, seamN: 18, seamDir: -1 }, '?maxN=20&seamN=18&seamDir=down'],
  [{ minN: 3 }, '?minN=3'],
  [{ minN: 4, maxN: 4, seamN: 9, seamDir: -1 }, '?minN=4&maxN=4'],
  [{ seamDir: -1 }, ''],
];

// Texts no page would write. The number is how many settings may differ
// from the defaults (0: every part is refused); null where the text names no setting.
const HOSTILE = [
  ['', null], ['?', null], ['?&&&=&==&=5&maxN', null], ['?colour=red&max=12&MAXN=12', null], ['?view=__proto__', null], ['?#maxN=12', null],
  ['?__proto__=1&constructor=1&prototype=1&hasOwnProperty=1&toString=1&__defineGetter__=1', null],
  ['?__proto__=ffffff&constructor=ff8a3d&toString=ff8a3d&valueOf=ff8a3d', null],
  ['?easing=constructor&seamDir=__proto__', 0], ['?easing=&seamDir=-1&easing=Linear', 0],
  ['?maxN=&minN= 3&lineW=abc&lineGlow=NaN&dotSize=Infinity&moveMs=1e3&fadeMs=0x10&baseHue=1,5&dotGlow=+5&birthMs=-', 0],
  ['?maxN=9999&baseHue=-5', 1], ['?maxN=-9999', 1], ['?lineW=0.3333&dotSize=4.49', 1], [`?baseHue=${'9'.repeat(400)}`, 1], ['?moveMs=99999999999999999999&lineAlpha=0', 2],
  ['?bg=red&lineColor=12345&dotColor=1234567&bg=url(x)&bg=fff&bg=gggggg&bg=##123456', 0],
  ['?loop=true&reverse=no&multiOn=2&blendLines=&showCount=01', 0],
  ['?maxN=%', 0], ['?maxN=%E0%A4%A&easing=linear', 1], ['?bg=%00&maxN=1%002', 0], ['?maxN=<img src=x onerror=alert(1)>', 0], ['?easing=\u202elinear', 0],
  [`?${'maxN=5&'.repeat(14_000)}`, 1], [`?${'x'.repeat(100_000)}`, null], [`?bg=${'0'.repeat(100_000)}`, 0], [`?maxN=${'1'.repeat(100_000)}`, 1], [`?${'&'.repeat(100_000)}`, null], [`?${'%'.repeat(100_000)}`, null],
];

class Broken extends Error {}
const shown = (text) => JSON.stringify(text.length > 120 ? `${text.slice(0, 100)}… (${text.length} characters)` : text);
const same = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9);

// Stop at the first setting in which a look is not the one wanted.
function mustBe(look, wanted, text) {
  for (const key of Object.keys(wanted)) {
    if (!same(look[key], wanted[key])) throw new Broken(`the text ${shown(text)} gives ${key} ${look[key]}, not ${wanted[key]}`);
  }
}

// The setting a slider makes at the nth of its steps.
const stepped = ([low, , step], n, key) => Number((low + n * step).toFixed(2)) * (PERCENT.includes(key) ? 0.01 : 1);
const stepsOf = ([low, high, step]) => Math.round((high - low) / step);

// Whether the controls could make this look, whatever it came from.
function mustBePossible(look, { NUMBERS, DEFAULTS }, text) {
  const refuse = (key) => {
    throw new Broken(`the text ${shown(text)} gives ${key} ${JSON.stringify(look[key])}, which its control can't be set to`);
  };
  const extra = Object.keys(look).find((key) => !(key in DEFAULTS)) ?? Object.keys(DEFAULTS).find((key) => !Object.hasOwn(look, key));
  if (extra) refuse(extra);
  if (Object.getPrototypeOf(look) !== Object.prototype) throw new Broken(`the text ${shown(text)} gives a look with another prototype`);
  for (const [key, value] of Object.entries(look)) {
    if (key in NUMBERS) {
      const n = Math.round(((PERCENT.includes(key) ? value * 100 : value) - NUMBERS[key][0]) / NUMBERS[key][2]);
      if (typeof value !== 'number' || !(n >= 0 && n <= stepsOf(NUMBERS[key])) || !same(value, stepped(NUMBERS[key], n, key))) refuse(key);
    } else if (key === 'seamDir') { if (value !== 1 && value !== -1) refuse(key); }
    else if (key === 'easing') { if (!EASINGS.includes(value)) refuse(key); }
    else if (typeof DEFAULTS[key] === 'boolean') { if (typeof value !== 'boolean') refuse(key); }
    else if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/.test(value)) refuse(key);
  }
  if (look.minN > look.maxN) refuse('minN');
  if (look.seamN > look.maxN) refuse('seamN');
}

function linksRead(Link) {
  if (!Object.isFrozen(Link.DEFAULTS)) throw new Broken('DEFAULTS is not frozen, so a running page could change what addresses mean');
  mustBePossible({ ...Link.DEFAULTS }, Link, 'DEFAULTS');
  for (const [text, changes, view = null] of LINKS) {
    const link = Link.read(text);
    if (!link) throw new Broken(`the link ${shown(text)} is not read as one`);
    mustBe(link.c, { ...Link.DEFAULTS, ...changes }, text);
    if (link.view !== view) throw new Broken(`the link ${shown(text)} gives view ${link.view}, not ${view}`);
  }
}

// The sliders' own min, max and step, from the markup.
function sameRanges(Link, html) {
  for (const [key, range] of Object.entries(Link.NUMBERS)) {
    const tag = html.match(new RegExp(`<input\\b[^>]*\\bid="${key}"[^>]*>`))?.[0] ?? '';
    const slider = ['min', 'max', 'step'].map((name) => Number(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? NaN));
    if (slider.some((v, i) => v !== range[i])) {
      throw new Broken(`NUMBERS has ${key} from ${range.join(', ')} (least, most, step), and its slider has ${slider.join(', ')}; make them the same`);
    }
  }
  const missing = Object.keys(Link.DEFAULTS).find((key) => typeof Link.DEFAULTS[key] === 'number' && key !== 'seamDir' && !Link.NUMBERS[key]);
  if (missing) throw new Broken(`NUMBERS has no ${missing}, so a link can't carry it`);
}

// A look as it plays: its seam within the range, and up where an end leaves one way out.
function inUse(look) {
  const seamN = Math.max(look.minN, Math.min(look.maxN, look.seamN));
  return { ...look, seamN, seamDir: seamN === look.minN || seamN === look.maxN ? 1 : look.seamDir };
}

function onlyWhatIsInUse(Link) {
  for (const [changes, wanted] of IN_USE) {
    const address = Link.write(PAGE, { ...Link.DEFAULTS, ...changes }, null);
    if (address !== PAGE + wanted) throw new Broken(`the look ${JSON.stringify(changes)} has the address ${shown(address)}, not ${shown(PAGE + wanted)}`);
  }
}

// Returns how many looks went there and back.
function thereAndBack(Link) {
  const { DEFAULTS } = Link;
  let seed = 5;
  const random = (below) => (seed = (seed * 48271) % 2147483647) % below; // the same looks every time
  const values = (key) => {
    if (key in Link.NUMBERS) {
      const last = stepsOf(Link.NUMBERS[key]);
      return [0, 1, last - 1, last, random(last + 1)].map((n) => stepped(Link.NUMBERS[key], n, key));
    }
    if (key === 'seamDir') return [1, -1];
    if (key === 'easing') return EASINGS;
    if (typeof DEFAULTS[key] === 'boolean') return [true, false];
    return ['#000000', '#ffffff', `#${(random(0xffffff) + 0x1000000).toString(16).slice(1)}`];
  };
  const looks = Object.keys(DEFAULTS).flatMap((key) => values(key).map((v) => ({ ...DEFAULTS, [key]: v })));
  for (let i = 0; i < 2000; i += 1) {
    const look = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS)) if (random(3) === 0) look[key] = values(key)[random(values(key).length)];
    looks.push(look);
  }
  for (const look of looks) {
    if (look.minN > look.maxN) look.maxN = look.minN;
    for (const view of [null, 'stage']) {
      const address = Link.write(PAGE, look, view);
      const isUsual = Object.keys(DEFAULTS).every((key) => same(inUse(look)[key], DEFAULTS[key]));
      if ((address === PAGE) !== (isUsual && !view)) throw new Broken(`the address of ${isUsual ? "the page's usual look" : 'a look of its own'} is ${shown(address)}; only the usual look has the page's own`);
      if (address === PAGE) continue;
      const text = address.slice(PAGE.length);
      if (!/^\?[\w&=.-]+$/.test(text)) throw new Broken(`the text ${shown(text)} holds characters an app may escape or cut at`);
      const link = Link.read(text);
      mustBe(inUse(link.c), inUse(look), text);
      mustBePossible(link.c, Link, text);
      if (link.view !== view) throw new Broken(`the text ${shown(text)} gives view ${link.view}, not ${view}`);
    }
  }
  return looks.length;
}

function hostileTexts(Link) {
  for (const [text, changes] of HOSTILE) {
    let link;
    try {
      link = Link.read(text);
    } catch (err) {
      throw new Broken(`the text ${shown(text)} throws ${err}`);
    }
    if ((link === null) !== (changes === null)) throw new Broken(`the text ${shown(text)} is ${link ? '' : 'not '}read as a link`);
    if (!link) continue;
    mustBePossible(link.c, Link, text);
    if (link.view !== null) throw new Broken(`the text ${shown(text)} gives view ${link.view}`);
    const differ = Object.keys(Link.DEFAULTS).filter((key) => !same(link.c[key], Link.DEFAULTS[key]));
    if (differ.length > changes || (changes && !differ.length)) throw new Broken(`the text ${shown(text)} changes ${differ.join(', ') || 'nothing'}, not ${changes} setting(s)`);
  }
  if ({}.polluted !== undefined || Object.keys(Object.prototype).length) throw new Broken('a hostile text reached Object.prototype');
}

// Test the Link a script of the page html defines. Returns { error } or { summary }.
export function testLink(script, lineOffset, html) {
  try {
    // Node has no document, window or location: a Link that reaches for the page fails here.
    const Link = new Script(`(function () {${script}\nreturn Link; })`, { filename: 'index.html', lineOffset }).runInThisContext()();
    linksRead(Link);
    sameRanges(Link, html);
    onlyWhatIsInUse(Link);
    const looks = thereAndBack(Link);
    hostileTexts(Link);
    return { summary: `${looks.toLocaleString('en')} looks go into an address and back, and ${HOSTILE.length} hostile ones do no harm` };
  } catch (err) {
    if (!(err instanceof Broken)) return { error: `the links' script threw: ${err.stack ?? err}` };
    return { error: `links are broken: ${err.message}.\n  Look in <script id="link"> of index.html; build/link-test.mjs says what a link promises.` };
  }
}
