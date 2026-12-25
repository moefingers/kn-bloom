// build/svg-test.mjs — read the SVG files the page saves (the
// <script id="figure"> of index.html). `pnpm check` runs it.
//
// For each of many looks, still and moving:
//   1. the text is well-formed XML of a few harmless elements: no script,
//      no event attribute, and no address but the look's own link;
//   2. the moving file's stylesheet, worked out here as a browser would,
//      puts every point and chord where lap-reference.mjs does, and its
//      steps start when the reference's do;
//   3. the still file's lines and circles are at the reference's places;
//   4. the colors are the look's, and the same look gives the same text.
//
// What it does not prove: that a browser draws the file like the stage.
// That is seen in one.

import { Script } from 'node:vm';
import * as reference from './lap-reference.mjs';

const SIDE = 800;
const SOURCE = 'https://example.org/?maxN=5&easing=linear';
const BASE = {
  minN: 1, maxN: 7, seamN: 1, seamDir: 1, loop: false, reverse: true,
  moveMs: 650, birthMs: 175, stepPause: 0, turnPause: 600, fadeMs: 300,
  easing: 'elastic', elasticAmp: 1, elasticDecay: 10,
  lineW: 1.25, lineGlow: 14, lineAlpha: 0.75, lineColor: '#6ee7ff',
  dotSize: 4.5, dotGlow: 10, dotColor: '#ffffff',
  multiOn: true, baseHue: 0, blendLines: true,
  bg: '#05070c', ringAlpha: 0.1, showCount: false, highlightNew: false,
};
const LOOKS = [
  {},
  { maxN: 24 },
  { minN: 94, maxN: 96 },
  { maxN: 1 },
  { maxN: 1, turnPause: 0 },
  { minN: 5, maxN: 5, seamN: 5 },
  { maxN: 2, elasticAmp: 4, elasticDecay: 2 },
  { easing: 'linear', minN: 3, maxN: 9, seamN: 5, seamDir: -1 },
  { easing: 'inout', seamN: 4, stepPause: 200, fadeMs: 0 },
  { easing: 'in', reverse: false, loop: true, fadeMs: 2000 },
  { easing: 'out', reverse: false, loop: true, turnPause: 0, maxN: 4 },
  { easing: 'overshoot', reverse: false, minN: 2, maxN: 6, seamN: 6 },
  { easing: 'elastic', elasticAmp: 0.4, reverse: false, seamN: 3, turnPause: 0, fadeMs: 0 },
  { multiOn: false, lineColor: '#1c2030', dotColor: '#402010', bg: '#f3f0e8', lineGlow: 0, dotGlow: 0 },
  { blendLines: false, baseHue: 200, ringAlpha: 0, dotSize: 0 },
  { moveMs: 4000, birthMs: 2000, stepPause: 3000, turnPause: 5000, fadeMs: 2000, maxN: 4 },
  { moveMs: 100, birthMs: 50, turnPause: 0, fadeMs: 50, showCount: true, highlightNew: true },
];

// Every element the files are made of, with its attributes. Whatever is not here is refused.
const PARTS = {
  svg: ['xmlns', 'width', 'height', 'viewBox', 'role'], title: [], metadata: [], style: [], defs: [],
  linearGradient: ['id', 'gradientUnits', 'x1', 'y1', 'x2', 'y2'], stop: ['offset', 'stop-color'],
  filter: ['id', 'filterUnits', 'x', 'y', 'width', 'height', 'color-interpolation-filters'], feGaussianBlur: ['stdDeviation'],
  rect: ['x', 'y', 'width', 'height', 'fill'], g: ['class', 'filter', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-opacity', 'opacity'],
  path: ['d', 'style', 'stroke'], line: ['x1', 'y1', 'x2', 'y2', 'opacity', 'stroke'],
  circle: ['cx', 'cy', 'r', 'fill', 'stroke', 'stroke-opacity', 'style', 'opacity'],
};

class Broken extends Error {}
const must = (ok, message) => {
  if (!ok) throw new Broken(message());
};
const nameOf = (look) => Object.entries(look).map(([k, v]) => `${k} ${v}`).join(', ') || 'the usual look';
const sin = (deg) => Math.sin((deg * Math.PI) / 180);
const cos = (deg) => Math.cos((deg * Math.PI) / 180);
const clamp = (lo, v, hi) => Math.max(lo, Math.min(hi, v));

// The elements of an XML text, in order, each { name, attrs, text }. Throws at the first
// thing an XML reader would refuse.
function parse(xml) {
  const elements = [];
  const open = [];
  let i = 0;
  while (i < xml.length) {
    if (xml.startsWith('<![CDATA[', i)) {
      const end = xml.indexOf(']]>', i);
      must(end > 0 && open.length, () => 'a CDATA section is not closed');
      open.at(-1).text += xml.slice(i + 9, end);
      i = end + 3;
    } else if (xml[i] === '<') {
      const tag = /<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/y;
      tag.lastIndex = i;
      const m = tag.exec(xml);
      must(m, () => `not XML at ${JSON.stringify(xml.slice(i, i + 60))}`);
      if (m[1]) must(open.pop()?.name === m[2], () => `</${m[2]}> closes something else`);
      else {
        const pairs = [...m[3].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]);
        const element = { name: m[2], attrs: Object.fromEntries(pairs), text: '' };
        must(pairs.length === Object.keys(element.attrs).length, () => `<${m[2]}> has an attribute twice`);
        elements.push(element);
        if (!m[4]) open.push(element);
      }
      i = tag.lastIndex;
    } else {
      const next = xml.indexOf('<', i);
      const text = xml.slice(i, next < 0 ? xml.length : next);
      must(!/&(?!(?:amp|lt|gt|quot|apos);)/.test(text), () => `a bare & in ${JSON.stringify(text.slice(0, 60))}`);
      must(open.length || !text.trim(), () => `text outside the svg: ${JSON.stringify(text.slice(0, 60))}`);
      if (open.length) open.at(-1).text += text;
      i += text.length;
    }
  }
  must(!open.length, () => `<${open.at(-1)?.name}> is not closed`);
  return elements;
}

// Nothing in the file runs, loads or leads elsewhere.
function harmless(elements) {
  const ids = elements.map((e) => e.attrs.id).filter(Boolean);
  must(new Set(ids).size === ids.length, () => 'an id is used twice');
  for (const { name, attrs, text } of elements) {
    must(PARTS[name], () => `the file holds a <${name}>; if it is meant and harmless, add it to PARTS in build/svg-test.mjs`);
    for (const [key, value] of Object.entries(attrs)) {
      must(PARTS[name].includes(key), () => `<${name}> has the attribute ${key}="${value.slice(0, 60)}"; if it is meant and harmless, add it to PARTS in build/svg-test.mjs`);
      if (key === 'xmlns') must(value === 'http://www.w3.org/2000/svg', () => `the namespace is ${value}`);
      else must(!/[a-z]+:\/\/|\/\/|javascript:|data:/i.test(value), () => `<${name}> names an address: ${key}="${value.slice(0, 60)}"`);
      for (const [, id] of value.matchAll(/url\(([^)]*)\)/g)) must(id[0] === '#' && ids.includes(id.slice(1)), () => `<${name}> points at ${id}, which is not in the file`);
      must(!/NaN|undefined|Infinity|null/.test(value), () => `<${name}> has ${key}="${value.slice(0, 60)}"`);
    }
    if (name === 'style') must(!/url\(|@import|\/\/|NaN|undefined|Infinity/.test(text), () => 'the stylesheet names an address or holds a value that is none');
    else if (name !== 'metadata' && name !== 'title') must(!text.trim(), () => `<${name}> holds the text ${JSON.stringify(text.slice(0, 60))}`);
  }
  must(elements.filter((e) => e.name === 'title').length === 1 && elements[1].text, () => 'the file has no <title> first, for a screen reader to say');
  must(elements.find((e) => e.name === 'metadata')?.text === SOURCE.replaceAll('&', '&amp;'), () => 'the <metadata> is not the link to the look');
}

// hsl(hue, 85%, 60%) as three numbers of 255.
function rgbOf(hue) {
  const h = ((((hue % 360) + 360) % 360) / 60);
  const x = 1 - Math.abs((h % 2) - 1);
  const [r, g, b] = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]][Math.floor(h)];
  return [r, g, b].map((v) => 255 * (0.26 + 0.68 * v));
}
const isColor = (hex, rgb) => /^#[0-9a-f]{6}$/.test(hex) && rgb.every((v, i) => Math.abs(parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) - v) <= 1);

function colors(c, elements, dots) {
  const hue = (k) => c.baseHue + (k * 360) / c.maxN;
  dots.forEach((dot, i) => {
    const k = i % (dots.length / (c.dotGlow > 0 ? 2 : 1));
    must(c.multiOn ? isColor(dot.attrs.fill, rgbOf(hue(k))) : dot.attrs.fill === c.dotColor, () => `point ${k + 1} is ${dot.attrs.fill}`);
  });
  elements.forEach(({ name, attrs }, at) => {
    if (name !== 'linearGradient') return;
    const [i, j] = attrs.id.slice(1).split('-').map(Number);
    let between = hue(j) - hue(i);
    if (between >= 180) between -= 360; // the short way round
    const stops = elements.slice(at + 1, at + 4).map((e) => e.attrs['stop-color']);
    [hue(i), hue(i) + between / 2, hue(j)].forEach((h, n) => must(isColor(stops[n], rgbOf(h)), () => `the chord between points ${i + 1} and ${j + 1} is ${stops[n]} at its stop ${n + 1}`));
  });
  must(elements.find((e) => e.name === 'rect').attrs.fill === c.bg, () => 'the ground is another color');
}

// The stylesheet of a moving file as functions of time: tracks to numbers, rules to places.
function readStyle(css) {
  const tracks = {};
  for (const [, name, body] of css.matchAll(/@keyframes (\w+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)) {
    tracks[name] = [...body.matchAll(/([\d.]+)%\{([^}]*)\}/g)].map(([, percent, text]) => {
      const values = Object.fromEntries([...text.matchAll(/--(\w):(-?[\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
      const ease = text.match(/linear\(([^)]*)\)/)?.[1].split(',').map((p) => p.split(' '));
      return { at: Number(percent) / 100, values, ease: ease?.map(([v, x], i) => [x ? parseFloat(x) / 100 : i ? 1 : 0, Number(v)]) };
    });
    tracks[name].forEach((k, i, all) => must(!i || k.at > all[i - 1].at, () => `the keyframes of ${name} are out of order at ${100 * k.at}%`));
  }
  const animation = css.match(/animation:([^}]*)\}/)?.[1] ?? '';
  const runs = animation.split(/,(?![^(]*\))/).filter(Boolean).map((text) => text.split(' '));
  const base = Object.fromEntries([...css.match(/\.figure\{([^}]*)\}/)[1].matchAll(/--(\w):([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));

  // The four numbers at a fraction x of the lap.
  const numbersAt = (x) => {
    const out = { ...base };
    for (const [name, , , timing] of runs) {
      for (const key of new Set(tracks[name].flatMap((k) => Object.keys(k.values)))) {
        const frames = tracks[name].filter((k) => key in k.values);
        const i = frames.findLastIndex((k) => k.at <= x);
        const [from, to] = [frames[Math.max(0, i)], frames[Math.min(frames.length - 1, i + 1)]];
        let p = to.at > from.at ? clamp(0, (x - from.at) / (to.at - from.at), 1) : 0;
        if (timing === 'step-end') p = 0;
        else if (from.ease) {
          const e = from.ease.findIndex(([at]) => at >= p);
          const [a, b] = [from.ease[Math.max(0, e - 1)], from.ease[e]];
          p = b[0] > a[0] ? a[1] + ((b[1] - a[1]) * (p - a[0])) / (b[0] - a[0]) : b[1];
        }
        out[key] = from.values[key] + (to.values[key] - from.values[key]) * p;
      }
    }
    return out;
  };

  // A CSS expression as a function of the variables: degrees and pixels are plain numbers here.
  const rule = (selector) => {
    const text = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').includes(selector)).map((m) => m[2]).join(';');
    const js = (value) => value.replace(/calc/g, '').replace(/(\d)(?:deg|px)/g, '$1').replace(/var\(--(\w+)\)/g, '(v.$1)');
    const parts = text.split(';').filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')), d.slice(d.indexOf(':') + 1)]);
    const lines = parts.map(([key, value]) => {
      if (key.startsWith('--')) return `v[${JSON.stringify(key.slice(2))}]=${js(value)};`;
      if (key === 'opacity') return `out.opacity=${js(value)};`;
      if (key !== 'transform') throw new Broken(`the rule for ${selector} sets ${key}, which build/svg-test.mjs can't work out; teach it`);
      const list = [...value.matchAll(/(rotate|translateY|scaleX)(\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\))/g)];
      return `out.transform=[${list.map(([, fn, arg]) => `['${fn}',${js(arg)}]`).join(',')}];`;
    });
    return new Function('v', 'sin', 'cos', 'clamp', `const out={};${lines.join('')}return out;`);
  };
  const [path, circle] = ['.figure path', '.figure circle'].map(rule);
  const apply = (fn, vars, x) => {
    const { transform, opacity } = fn({ ...vars }, sin, cos, clamp);
    let [px, py] = [x, 0];
    for (const [kind, by] of transform.reverse()) {
      if (kind === 'scaleX') {
        must(Math.abs(by) < 1.0001, () => `a line is stretched ${by.toFixed(1)} times, and some browsers then draw a streak past its end; draw it long and shorten it`);
        px *= by;
      }
      else if (kind === 'translateY') py += by;
      else [px, py] = [px * cos(by) - py * sin(by), px * sin(by) + py * cos(by)];
    }
    return { x: px, y: py, opacity };
  };
  return { runs, tracks, numbersAt, chordEnd: (v, x) => apply(path, v, x), dot: (v) => apply(circle, v, 0) };
}

const inline = (style) => Object.fromEntries(style.split(';').map((d) => d.match(/^--(\w):(\d+)$/).slice(1)).map(([k, v]) => [k, Number(v)]));
const radius = (c) => Math.max(0, SIDE / 2 - Math.max(26, c.lineGlow + 14));
const placeOf = (angle, r) => [r * sin(angle), -r * cos(angle)];

// A moving file against the reference, stepped 1 ms at a time. Returns the moments compared.
function movingFile(c, elements) {
  const css = elements.find((e) => e.name === 'style').text;
  const file = readStyle(css);
  const r = radius(c);
  const chords = elements.filter((e) => e.name === 'path').map((e) => ({ ...inline(e.attrs.style), ends: e.attrs.d.match(/^M(-?[\d.]+) 0H(-?[\d.]+)$/).slice(1).map(Number) }));
  const dots = elements.filter((e) => e.name === 'circle' && e.attrs.style).map((e) => inline(e.attrs.style));
  for (let j = 1; j < c.maxN; j += 1) for (let i = 0; i < j; i += 1) must(chords.some((v) => v.i === i && v.j === j), () => `there is no chord between points ${i + 1} and ${j + 1}`);
  if (c.dotSize > 0) for (let j = 0; j < c.maxN; j += 1) must(dots.some((v) => v.j === j), () => `there is no point ${j + 1}`);

  const compareAt = (x, look, when) => {
    const numbers = file.numbersAt(x);
    const near = 0.0012 * 180 * (Math.PI / 180) * r + 0.1; // the easing's thousandth of the widest move, in pixels
    const check = (what, got, angle, opacity) => {
      must(Math.abs(got.opacity - opacity) < 0.006, () => `${when()}: ${what} has opacity ${got.opacity.toFixed(3)}, the reference ${opacity.toFixed(3)}`);
      if (opacity === 0) return;
      const [px, py] = placeOf(angle, r);
      must(Math.hypot(got.x - px, got.y - py) < near, () => `${when()}: ${what} is at ${got.x.toFixed(1)}, ${got.y.toFixed(1)}, and the reference has it at ${px.toFixed(1)}, ${py.toFixed(1)}`);
    };
    const n = look.angles.length;
    const visible = (k) => (k >= n ? 0 : k === look.newest ? look.fade : 1);
    for (const v of dots.slice(0, c.maxN)) check(`point ${v.j + 1}`, file.dot({ ...numbers, ...v }), look.angles[v.j], visible(v.j));
    for (const v of chords.slice(0, (c.maxN * (c.maxN - 1)) / 2)) {
      for (const [end, k] of [[v.ends[0], v.i], [v.ends[1], v.j]]) check(`the chord ${v.i + 1}-${v.j + 1} at point ${k + 1}`, file.chordEnd({ ...numbers, ...v }, end), look.angles[k], visible(v.j));
    }
  };

  // The reference's lap: when each step starts, and how long it all lasts.
  const s = reference.start(c);
  const starts = new Set([0]);
  const looks = [[0, reference.look(s, c)]];
  while (!s.ended) {
    reference.advance(s, 1, c);
    if (s.phaseStart < s.vt || s.ended) starts.add(s.phaseStart);
    if (s.vt % 37 === 0) looks.push([s.vt, { ...reference.look(s, c), angles: [...s.angles] }]);
    if (s.vt > 1e6) throw new Broken('the reference finds no end to the lap');
  }
  const stands = c.minN === c.maxN;
  // Without its animation, what a person who wants less motion sees.
  const complete = { angles: Array.from({ length: c.maxN }, (_, k) => (k * 360) / c.maxN), newest: -1, fade: 1 };
  must(css.includes('@media (prefers-reduced-motion:no-preference){.figure{animation:') || stands, () => 'the animation runs for people who ask for less motion');
  const { runs } = file;
  runs.length = 0;
  compareAt(0, complete, () => 'standing still');
  if (stands) {
    must(!/@keyframes|animation/.test(css), () => 'a figure that never changes has an animation');
    return 1;
  }
  runs.push(...readStyle(css).runs);
  const length = Math.max(...[...starts].filter((t) => t <= s.vt));
  const loops = c.reverse || c.loop;
  for (const [name, ms, count] of runs) {
    must(parseFloat(ms) === length, () => `the track ${name} lasts ${ms}, and the reference's lap ${length} ms`);
    must(count === (loops ? 'infinite' : 'both'), () => `the track ${name} runs ${count}, and the lap ${loops ? 'loops' : 'stops at its end'}`);
  }
  must(runs.length === 3, () => `the animation has ${runs.length} tracks, not place, count and order`);
  for (const t of starts) {
    if (t > length) continue;
    const off = Math.min(...file.tracks.place.map((k) => Math.abs(k.at * length - t)));
    must(off < 0.05 + length * 1e-7, () => `the reference starts a step at ${t} ms, and the file's nearest keyframe is ${off.toFixed(2)} ms away`);
  }
  must(file.tracks.place.length === starts.size + (starts.has(length) ? 0 : 1), () => `the file has ${file.tracks.place.length - 1} steps, the reference ${starts.size - 1}`);
  // The instant a step starts belongs to the one before it as well, so it is not compared.
  for (const [t, look] of looks) if (t < length && !starts.has(t)) compareAt(t / length, look, () => `at ${t} ms of ${length}`);
  return looks.length;
}

// Still files of a few moments of the lap against the reference. Returns how many.
function stillFiles(Lap, Figure, c, read) {
  const s = reference.start(c);
  const lap = Lap.of(c);
  let n = 0;
  for (let t = 0; t < Math.min(lap.ms, 20_000); t += 1) {
    if (t) reference.advance(s, 1, c);
    if (t % 463 !== 0) continue;
    n += 1;
    const look = reference.look(s, c);
    const elements = read(() => Figure.still(c, Lap.at(c, lap, t), SIDE, SOURCE), `still, at ${t} ms`);
    const lines = elements.filter((e) => e.name === 'line');
    const dots = elements.filter((e) => e.name === 'circle' && 'cx' in e.attrs);
    const count = look.angles.length;
    const wanted = [];
    for (let i = 0; i < count; i += 1) for (let j = i + 1; j < count; j += 1) wanted.push([i, j]);
    must(lines.length === wanted.length * (c.lineGlow > 0 && count > 1 ? 2 : 1), () => `there are ${lines.length} lines for ${wanted.length} chords`);
    must(dots.length === (c.dotSize > 0 ? count * (c.dotGlow > 0 ? 2 : 1) : 0), () => `there are ${dots.length} circles for ${count} points`);
    const near = (x, y, k, what) => {
      const [px, py] = placeOf(look.angles[k], radius(c));
      must(Math.hypot(x - px, y - py) < 0.02, () => `${what} is at ${x}, ${y}, and the reference has it at ${px.toFixed(2)}, ${py.toFixed(2)}`);
    };
    const seen = (attrs, k, what) => must(Math.abs(Number(attrs.opacity ?? 1) - (k === look.newest ? look.fade : 1)) < 0.001, () => `${what} has opacity ${attrs.opacity ?? 1}`);
    lines.forEach(({ attrs }, at) => {
      const [i, j] = wanted[at % wanted.length];
      near(attrs.x1, attrs.y1, i, `the chord ${i + 1}-${j + 1}'s start`);
      near(attrs.x2, attrs.y2, j, `the chord ${i + 1}-${j + 1}'s end`);
      seen(attrs, j, `the chord ${i + 1}-${j + 1}`);
    });
    dots.forEach(({ attrs }, at) => {
      near(attrs.cx, attrs.cy, at % count, `point ${(at % count) + 1}`);
      seen(attrs, at % count, `point ${(at % count) + 1}`);
    });
    colors(c, elements, dots);
  }
  return n;
}

// Test the Figure a script of the page html defines, on the Lap of the same page. Returns
// { error } or { summary }.
export function testSvg(script, lineOffset, html) {
  let now = '';
  try {
    const lapScript = html.match(/<script id="lap">([\s\S]*?)<\/script>/)?.[1];
    const Lap = new Function(`${lapScript}\nreturn Lap;`)();
    // Node has no document or window, and the clocks are taken away.
    const Figure = new Script(`(function (Lap, Date, performance) {${script}\nreturn Figure; })`, { filename: 'index.html', lineOffset }).runInThisContext()(Lap);
    let moments = 0;
    for (const over of LOOKS) {
      const c = { ...BASE, ...over };
      const read = (make, what) => {
        now = `${nameOf(over)} (${what})`;
        const text = make();
        must(text === make(), () => 'the same look gave two different texts');
        const elements = parse(text);
        harmless(elements);
        return elements;
      };
      const elements = read(() => Figure.moving(c, SIDE, SOURCE), 'moving');
      moments += movingFile(c, elements);
      colors(c, elements, elements.filter((e) => e.name === 'circle' && e.attrs.style));
      moments += stillFiles(Lap, Figure, c, read);
    }
    return { summary: `the SVG files of ${LOOKS.length} looks are harmless, and right at ${moments.toLocaleString('en')} moments` };
  } catch (err) {
    if (!(err instanceof Broken)) return { error: `the SVG test stopped at ${now || 'its start'}: ${err.stack ?? err}` };
    return { error: `an SVG file is wrong, with ${now}:\n  ${err.message}.\n  Look in <script id="figure"> of index.html; build/svg-test.mjs says what a file promises.` };
  }
}
