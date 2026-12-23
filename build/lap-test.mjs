// build/lap-test.mjs — hold the page's Lap (the <script id="lap"> of
// index.html) to the reference in lap-reference.mjs. `pnpm check` runs it.
//
// Three comparisons, over the same settings:
//   1. any moment of a lap by itself, at every millisecond;
//   2. the frames of a lap at several frame rates, as an export takes them;
//   3. a running animation with uneven frames and settings changed on the way.
//
// What this proves: which points stand where, how faded and how grown the
// newest is, and how long a lap lasts. What it does not prove: how any of
// it is drawn.

import { Script } from 'node:vm';
import * as reference from './lap-reference.mjs';

// index.html's defaults for the settings a lap depends on. A failure names
// the settings that differ from these.
const DEFAULTS = {
  minN: 1, maxN: 7, seamN: 1, seamDir: 1, reverse: true, loop: false,
  moveMs: 650, birthMs: 175, stepPause: 0, turnPause: 600, fadeMs: 300,
  easing: 'elastic', elasticAmp: 1, elasticDecay: 10,
};
const RANGES = [[1, 1], [1, 2], [1, 7], [3, 6], [23, 24], [24, 24]];
const ENDS = [{ reverse: true, loop: false }, { reverse: false, loop: true }, { reverse: true, loop: true }, { reverse: false, loop: false }];
const MOTIONS = [
  { easing: 'inout' }, { easing: 'linear' }, { easing: 'in' }, { easing: 'out' }, { easing: 'overshoot' }, { easing: 'elastic' },
  { easing: 'elastic', elasticAmp: 0, elasticDecay: 2 }, { easing: 'elastic', elasticAmp: 0.5 }, { easing: 'elastic', elasticAmp: 4, elasticDecay: 20 },
];
const TIMINGS = [
  { moveMs: 100, birthMs: 50, stepPause: 0, turnPause: 0, fadeMs: 0 },
  { moveMs: 150, birthMs: 75, stepPause: 0, turnPause: 100, fadeMs: 2000 }, // fades longer than the move
  { moveMs: 200, birthMs: 50, stepPause: 50, turnPause: 0, fadeMs: 100 },
  { moveMs: 100, birthMs: 125, stepPause: 100, turnPause: 50, fadeMs: 150 },
];
const RARE = [
  {},
  { maxN: 24 },
  { stepPause: 3000, turnPause: 5000, maxN: 3 },
  { moveMs: 4000, birthMs: 2000, fadeMs: 2000, maxN: 2 },
];
const FRAME_RATES = [10, 30, 60, 120, 144];
const FRAME_LIMIT = 100_000;
const NEAR = 1e-9; // rounding only

// Every range with each seam, heading and end of the lap; motions and
// timings take turns, so that each comes up with the others and each end.
function allSettings() {
  const list = RARE.map((rare) => ({ ...DEFAULTS, ...rare }));
  for (const [minN, maxN] of RANGES)
    for (let seamN = minN; seamN <= maxN; seamN += 1)
      for (const seamDir of [1, -1])
        for (const end of ENDS) {
          const i = list.length;
          const timing = TIMINGS[(i + Math.floor(i / 4)) % TIMINGS.length];
          list.push({ ...DEFAULTS, minN, maxN, seamN, seamDir, ...end, ...MOTIONS[i % MOTIONS.length], ...timing });
        }
  return list;
}

const nameOf = (c) => Object.keys(DEFAULTS).filter((k) => c[k] !== DEFAULTS[k]).map((k) => `${k} ${c[k]}`).join(', ') || 'the defaults';

class Difference extends Error {}

// Stop at the first value in which a moment is not the reference's.
function compare(moment, expected, when) {
  const differs = (name, got, want) => {
    if (got === want || Math.abs(got - want) <= NEAR) return;
    throw new Difference(`${when()}: ${name} is ${got}, the reference says ${want}`);
  };
  differs('phase', moment.phase, expected.phase);
  differs('the number of points', moment.angles.length, expected.angles.length);
  for (let i = 0; i < expected.angles.length; i += 1) differs(`the angle of point ${i + 1}`, moment.angles[i], expected.angles[i]);
  for (const key of ['dir', 'newest', 'fade', 'spawnScale']) differs(key, moment[key], expected[key]);
}

// 1. Every millisecond of the lap, each moment asked for by itself.
function everyMoment(Lap, c) {
  const lap = Lap.of(c);
  const s = reference.start(c);
  const when = (t) => () => `${nameOf(c)}\n  at ${t} ms of the lap's ${lap.ms}`;
  compare(Lap.at(c, lap, 0), reference.look(s, c), when(0));
  let t = 0;
  while (!s.ended && t <= lap.ms) {
    t += 1;
    reference.advance(s, 1, c);
    if (t < lap.ms) compare(Lap.at(c, lap, t), reference.look(s, c), when(t));
  }
  // The reference sees a hold of no length one step late.
  const late = lap.steps.at(-1).phase === 'hold' && lap.steps.at(-1).ms === 0 ? 1 : 0;
  if (!s.ended || t !== lap.ms + late) {
    throw new Difference(`${nameOf(c)}\n  the lap's length is ${lap.ms} ms, the reference ${s.ended ? `ends it at ${t - late}` : 'has not ended it by then'}`);
  }
  return t;
}

// 2. The frames an export takes.
function everyFrame(Lap, c, fps) {
  const frames = Lap.framesOf(c, 1000 / fps, FRAME_LIMIT);
  const s = reference.start(c);
  let i = 0;
  for (; !s.ended; i += 1) {
    reference.advance(s, 1000 / fps, c);
    const frame = frames[i];
    if (frame) compare(Lap.momentIn(c, frame.step, frame.at), reference.look(s, c), () => `${nameOf(c)}\n  in frame ${i + 1} at ${fps} frames a second`);
  }
  if (i !== frames.length) throw new Difference(`${nameOf(c)}\n  a lap at ${fps} frames a second has ${frames.length} frames, the reference counts ${i}`);
  if (Lap.framesOf(c, 1000 / fps, i - 1) !== null || Lap.framesOf(c, 1000 / fps, i)?.length !== i) {
    throw new Difference(`${nameOf(c)}\n  the frame limit does not let through exactly the laps of up to that many frames`);
  }
  return i;
}

// 3. A long run in which frames come unevenly and settings change under way.
function longRun(Lap, all) {
  let seed = 7;
  const random = (below) => (seed = (seed * 48271) % 2147483647) % below; // the same run every time
  let c = { ...DEFAULTS };
  const s = reference.start(c);
  let place = { step: Lap.firstStep(c), start: 0 };
  let moment = Lap.momentIn(c, place.step, 0);
  let clock = 0;
  let changed = 'nothing yet';
  const frames = 60_000;
  for (let i = 0; i < frames; i += 1) {
    if (random(40) === 0) {
      const other = all[random(all.length)];
      const keys = [['minN', 'maxN'], ['seamN', 'seamDir'], ['reverse', 'loop'], ['easing', 'elasticAmp', 'elasticDecay'], ['moveMs', 'birthMs'], ['stepPause', 'turnPause'], ['fadeMs']][random(7)];
      const before = c;
      c = { ...c, ...Object.fromEntries(keys.map((k) => [k, other[k]])) };
      changed = `${keys.map((k) => `${k} ${before[k]} to ${c[k]}`).join(', ')} before frame ${i + 1}`;
    }
    const dt = [4, 1000 / 144, 1000 / 60, 1000 / 60, 40, 100][random(6)];
    clock += dt;
    reference.advance(s, dt, c);
    place = Lap.placeAfter(c, place, clock, dt);
    moment = Lap.momentIn(c, place.step, clock - place.start);
    compare(moment, reference.look(s, c), () => `${nameOf(c)}\n  in frame ${i + 1} of the long run, at ${clock.toFixed(1)} ms; the last change was ${changed}`);
  }
  return frames;
}

// Test the Lap a script defines. Returns { error } or { summary }.
export function testLap(script, lineOffset) {
  const all = allSettings();
  try {
    // Node has no document or window, and the clocks are taken away: a Lap
    // that reaches for the page or for the time of day fails here.
    const wrapped = new Script(`(function (Date, performance) {${script}\nreturn Lap; })`, { filename: 'index.html', lineOffset });
    const Lap = wrapped.runInThisContext()();
    let moments = 0;
    all.forEach((c, i) => {
      moments += everyMoment(Lap, c);
      moments += everyFrame(Lap, c, FRAME_RATES[i % FRAME_RATES.length]);
    });
    moments += longRun(Lap, all);
    return { summary: `the lap is the reference's at ${moments.toLocaleString('en')} moments of ${all.length} settings` };
  } catch (err) {
    if (!(err instanceof Difference)) return { error: `the lap's script threw: ${err.stack ?? err}` };
    return {
      error:
        `the lap is not the reference's, with ${err.message}\n` +
        '  Not meant: fix <script id="lap"> in index.html. Meant: make the same change in build/lap-reference.mjs, and say in CHANGELOG.md what a person will see.',
    };
  }
}
