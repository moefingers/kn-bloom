// build/link-test.mjs — hold the page's Link (the <script id="link"> of
// index.html) to its promises. `pnpm check` runs it.
//
//   1. The defaults a v1 link leaves out are the ones below, and old links
//      still read as they did.
//   2. Each number's range and step are its slider's.
//   3. A look written as text reads back as the same look.
//   4. Whatever the text, the look it gives is one the controls could make.
//
// What it does not prove: what the page does with a look or with the
// address bar. That is seen in a browser.

import { Script } from 'node:vm';

// A copy, so that a change to the page's table is noticed. Links leave
// these values out, so changing one changes links people already have.
const V1 = {
  minN: 1, maxN: 7, seamN: 1, seamDir: 1, loop: false, reverse: true,
  moveMs: 650, birthMs: 175, stepPause: 0, turnPause: 600, fadeMs: 300,
  easing: 'elastic', elasticAmp: 1, elasticDecay: 10,
  lineW: 1.25, lineGlow: 14, lineAlpha: 0.75, lineColor: '#6ee7ff',
  dotSize: 4.5, dotGlow: 10, dotColor: '#ffffff',
  multiOn: true, baseHue: 0, blendLines: true,
  bg: '#05070c', ringAlpha: 0.1, showCount: false, highlightNew: false,
};
const EASINGS = ['inout', 'linear', 'in', 'out', 'overshoot', 'elastic'];
const PERCENT = ['lineAlpha', 'ringAlpha'];

// Links as people have them, and what each changes from V1.
const LINKS = [
  ['#v1', {}],
  ['#v1&maxN=12&easing=linear', { maxN: 12, easing: 'linear' }],
  ['#v1&minN=3&maxN=9&seamN=5&seamDir=down&reverse=0&loop=1', { minN: 3, maxN: 9, seamN: 5, seamDir: -1, reverse: false, loop: true }],
  ['#v1&multiOn=0&lineColor=ff8a3d&dotColor=fff0d8&bg=140a07&lineAlpha=90&ringAlpha=0', { multiOn: false, lineColor: '#ff8a3d', dotColor: '#fff0d8', bg: '#140a07', lineAlpha: 0.9, ringAlpha: 0 }],
  ['#v1&lineW=0.5&elasticAmp=1.8&baseHue=200&view=stage', { lineW: 0.5, elasticAmp: 1.8, baseHue: 200 }, 'stage'],
  ['v1%26maxN%3D12', { maxN: 12 }], // escaped by an app on the way
  ['#v1&bg=%23140A07', { bg: '#140a07' }],
  ['#v1&maxN=3&maxN=5', { maxN: 5 }],
  ['#v1&minN=9&maxN=4', { minN: 4, maxN: 4 }],
];

// Texts no page would write. The number is how many settings may differ
// from V1 (0: every part is refused); null where the text is no link.
const HOSTILE = [
  ['', null], ['#', null], ['#v2&maxN=12', null], ['#maxN=12', null], ['#V1', null], ['#v1x&maxN=3', null], ['# v1', null], ['#=v1', null],
  ['#v1&', 0], ['#v1&&&=&==&=5&maxN', 0], ['#v1&colour=red&max=12&MAXN=12', 0],
  ['#v1&__proto__=1&constructor=1&prototype=1&hasOwnProperty=1&toString=1&__defineGetter__=1', 0],
  ['#v1&__proto__=ffffff&constructor=ff8a3d&toString=ff8a3d&valueOf=ff8a3d', 0],
  ['#v1&easing=constructor&seamDir=__proto__', 0], ['#v1&easing=&seamDir=-1&easing=Linear', 0], ['#v1&view=__proto__', 0],
  ['#v1&maxN=&minN= 3&lineW=abc&lineGlow=NaN&dotSize=Infinity&moveMs=1e3&fadeMs=0x10&baseHue=1,5&dotGlow=+5&birthMs=-', 0],
  ['#v1&maxN=9999&baseHue=-5', 1], ['#v1&maxN=-9999', 1], ['#v1&lineW=0.3333&dotSize=4.49', 1], [`#v1&baseHue=${'9'.repeat(400)}`, 1], ['#v1&moveMs=99999999999999999999&lineAlpha=0', 2],
  ['#v1&bg=red&lineColor=12345&dotColor=1234567&bg=url(x)&bg=fff&bg=gggggg&bg=##123456', 0],
  ['#v1&loop=true&reverse=no&multiOn=2&blendLines=&showCount=01', 0],
  ['#v1&maxN=%', 0], ['#v1&maxN=%E0%A4%A&easing=linear', 1], ['#v1&bg=%00&maxN=1%002', 0], ['#v1&maxN=<img src=x onerror=alert(1)>', 0], ['#v1&easing=\u202elinear', 0],
  [`#v1&${'maxN=5&'.repeat(14_000)}`, 1], [`#v1&${'x'.repeat(100_000)}`, 0], [`#v1&bg=${'0'.repeat(100_000)}`, 0], [`#v1&maxN=${'1'.repeat(100_000)}`, 1], [`#v1${'&'.repeat(100_000)}`, 0], [`#v1&${'%'.repeat(100_000)}`, 0],
];

class Broken extends Error {}
const shown = (text) => JSON.stringify(text.length > 120 ? `${text.slice(0, 100)}… (${text.length} characters)` : text);
const same = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9);

// Stop at the first setting in which a look is not the one wanted.
function mustBe(look, wanted, text) {
  for (const key of Object.keys(V1)) {
    if (!same(look[key], wanted[key])) throw new Broken(`the text ${shown(text)} gives ${key} ${look[key]}, not ${wanted[key]}`);
  }
}

// The setting a slider makes at the nth of its steps.
const stepped = ([low, , step], n, key) => Number((low + n * step).toFixed(2)) * (PERCENT.includes(key) ? 0.01 : 1);
const stepsOf = ([low, high, step]) => Math.round((high - low) / step);

// Whether the controls could make this look, whatever it came from.
function mustBePossible(look, NUMBERS, text) {
  const refuse = (key) => {
    throw new Broken(`the text ${shown(text)} gives ${key} ${JSON.stringify(look[key])}, which its control can't be set to`);
  };
  const extra = Object.keys(look).find((key) => !(key in V1)) ?? Object.keys(V1).find((key) => !Object.hasOwn(look, key));
  if (extra) refuse(extra);
  if (Object.getPrototypeOf(look) !== Object.prototype) throw new Broken(`the text ${shown(text)} gives a look with another prototype`);
  for (const [key, value] of Object.entries(look)) {
    if (key in NUMBERS) {
      const n = Math.round(((PERCENT.includes(key) ? value * 100 : value) - NUMBERS[key][0]) / NUMBERS[key][2]);
      if (typeof value !== 'number' || !(n >= 0 && n <= stepsOf(NUMBERS[key])) || !same(value, stepped(NUMBERS[key], n, key))) refuse(key);
    } else if (key === 'seamDir') { if (value !== 1 && value !== -1) refuse(key); }
    else if (key === 'easing') { if (!EASINGS.includes(value)) refuse(key); }
    else if (typeof V1[key] === 'boolean') { if (typeof value !== 'boolean') refuse(key); }
    else if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/.test(value)) refuse(key);
  }
  if (look.minN > look.maxN) refuse('minN');
}

function frozenDefaults(Link) {
  const key = [...new Set([...Object.keys(V1), ...Object.keys(Link.V1)])].find((k) => Link.V1[k] !== V1[k]);
  if (key) {
    throw new Broken(
      `V1's ${key} is ${Link.V1[key]}, and every v1 link was made with ${V1[key]}: links people already have would change their look. ` +
        "Put it back. The page's own defaults may change without it; a new setting needs a default here that looks as if it weren't there",
    );
  }
  if (!Object.isFrozen(Link.V1)) throw new Broken('V1 is not frozen, so a running page could change what links mean');
  for (const [text, changes, view = null] of LINKS) {
    const link = Link.read(text);
    if (!link) throw new Broken(`the link ${shown(text)} is not read as one`);
    mustBe(link.c, { ...V1, ...changes }, text);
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
  const missing = Object.keys(V1).find((key) => typeof V1[key] === 'number' && key !== 'seamDir' && !Link.NUMBERS[key]);
  if (missing) throw new Broken(`NUMBERS has no ${missing}, so a link can't carry it`);
}

// Returns how many looks went there and back.
function thereAndBack(Link) {
  let seed = 5;
  const random = (below) => (seed = (seed * 48271) % 2147483647) % below; // the same looks every time
  const values = (key) => {
    if (key in Link.NUMBERS) {
      const last = stepsOf(Link.NUMBERS[key]);
      return [0, 1, last - 1, last, random(last + 1)].map((n) => stepped(Link.NUMBERS[key], n, key));
    }
    if (key === 'seamDir') return [1, -1];
    if (key === 'easing') return EASINGS;
    if (typeof V1[key] === 'boolean') return [true, false];
    return ['#000000', '#ffffff', `#${(random(0xffffff) + 0x1000000).toString(16).slice(1)}`];
  };
  const looks = Object.keys(V1).flatMap((key) => values(key).map((v) => ({ ...V1, [key]: v })));
  for (let i = 0; i < 2000; i += 1) {
    const look = { ...V1 };
    for (const key of Object.keys(V1)) if (random(3) === 0) look[key] = values(key)[random(values(key).length)];
    looks.push(look);
  }
  const otherUsual = { ...V1, maxN: 9, bg: '#101010' }; // a page whose defaults have moved on
  for (const look of looks) {
    if (look.minN > look.maxN) look.maxN = look.minN;
    for (const usual of [V1, otherUsual]) {
      for (const view of [null, 'stage']) {
        const text = Link.write(look, usual, view);
        const isUsual = Object.keys(V1).every((key) => same(look[key], usual[key]));
        if ((text === '') !== (isUsual && !view)) throw new Broken(`the text of ${isUsual ? "the page's usual look" : 'a look of its own'} is ${shown(text)}; only the usual look has none`);
        if (text === '') continue;
        if (!/^v1[\w&=.-]*$/.test(text)) throw new Broken(`the text ${shown(text)} holds characters an app may escape or cut at`);
        const link = Link.read(`#${text}`);
        mustBe(link.c, look, text);
        mustBePossible(link.c, Link.NUMBERS, text);
        if (link.view !== view) throw new Broken(`the text ${shown(text)} gives view ${link.view}, not ${view}`);
      }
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
    mustBePossible(link.c, Link.NUMBERS, text);
    if (link.view !== null) throw new Broken(`the text ${shown(text)} gives view ${link.view}`);
    const differ = Object.keys(V1).filter((key) => !same(link.c[key], V1[key]));
    if (differ.length > changes || (changes && !differ.length)) throw new Broken(`the text ${shown(text)} changes ${differ.join(', ') || 'nothing'}, not ${changes} setting(s)`);
  }
  if ({}.polluted !== undefined || Object.keys(Object.prototype).length) throw new Broken('a hostile text reached Object.prototype');
}

// Test the Link a script of the page html defines. Returns { error } or { summary }.
export function testLink(script, lineOffset, html) {
  try {
    // Node has no document, window or location: a Link that reaches for the page fails here.
    const Link = new Script(`(function () {${script}\nreturn Link; })`, { filename: 'index.html', lineOffset }).runInThisContext()();
    frozenDefaults(Link);
    sameRanges(Link, html);
    const looks = thereAndBack(Link);
    hostileTexts(Link);
    return { summary: `${looks.toLocaleString('en')} looks go into a link and back, and ${HOSTILE.length} hostile ones do no harm` };
  } catch (err) {
    if (!(err instanceof Broken)) return { error: `the links' script threw: ${err.stack ?? err}` };
    return { error: `links are broken: ${err.message}.\n  Look in <script id="link"> of index.html; build/link-test.mjs says what a link promises.` };
  }
}
