// build/lap-reference.mjs — the lap worked out the slow, obvious way: a
// machine that only knows where it is, moved on one small step of time
// after another. `pnpm check` holds the page's Lap to it (lap-test.mjs).
//
// Nothing here is shared with index.html, on purpose: a slip in one shows
// up as a difference from the other. To change the animation, change both.
//
// A state is { phase, n, dir, angles, vt, phaseStart }: vt is the clock,
// phaseStart when the phase under way began. Phases, in order going up:
// hold, spawn, move; going down: hold, moveback, despawn.

const evenly = (n) => Array.from({ length: n }, (_, k) => (k * 360) / n);
const inOutCubic = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const outBack = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

// A spring's swing dying away; amp 1 is the plain one. Below 1 it is mixed
// with the same approach without the swing.
function elastic(t, { elasticAmp: amp, elasticDecay: decay }) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const turns = (2 * Math.PI) / 0.3;
  const left = 2 ** (-decay * t);
  const swing = (size) => size * left * Math.sin(turns * t - Math.asin(1 / size)) * (1 - t ** 8);
  if (amp > 1) return 1 + swing(amp);
  const plain = (1 - left) / (1 - 2 ** -decay);
  return plain + amp * (1 + swing(1) - plain);
}

const EASINGS = {
  inout: inOutCubic,
  linear: (t) => t,
  in: (t) => t ** 3,
  out: (t) => 1 - (1 - t) ** 3,
  overshoot: outBack,
  elastic,
};

const seamOf = (c) => Math.max(c.minN, Math.min(c.maxN, c.seamN));

// At the ends of the range the seam has one way out.
function seamDirOf(c) {
  if (seamOf(c) <= c.minN) return 1;
  if (seamOf(c) >= c.maxN) return -1;
  return c.seamDir;
}

const beatOf = (c) => c.birthMs + Math.round(c.birthMs * 0.55); // the birth, and a moment to settle

function backToSeam(s, c) {
  s.phase = 'hold';
  s.n = seamOf(c);
  s.dir = seamDirOf(c);
  s.angles = evenly(s.n);
}

// A state at the start of the lap, with the clock at 0.
export function start(c) {
  const s = { vt: 0, phaseStart: 0, scale: null, ended: false };
  backToSeam(s, c);
  return s;
}

function goUp(s) {
  s.phase = 'spawn';
  s.angles = [...evenly(s.n), evenly(s.n).at(-1)];
}

function goDown(s) {
  s.phase = 'moveback';
  s.from = evenly(s.n);
  s.to = [...evenly(s.n - 1), evenly(s.n - 1).at(-1)];
}

// Whether a formation just reached closes the lap.
function atSeam(s, c) {
  return s.n === seamOf(c) && (s.dir === seamDirOf(c) || s.n <= c.minN || s.n >= c.maxN);
}

// Move the state on by dt. `ended` says whether the lap closed in it.
export function advance(s, dt, c) {
  s.vt += dt;
  s.ended = false;
  const over = (ms) => s.vt - s.phaseStart >= ms;
  // The next phase begins when this one was due to end, less than two frames ago.
  const finish = (ms) => (s.phaseStart = Math.max(s.phaseStart + ms, s.vt - 2 * dt));

  if (s.phase === 'hold') {
    const top = s.n >= c.maxN;
    const bottom = s.n <= c.minN;
    const pause = s.n === c.maxN || s.n === c.minN ? c.turnPause : c.stepPause;
    if (over(pause)) {
      finish(pause);
      if (!(s.dir === 1 ? top : bottom)) {
        if (s.dir === 1) goUp(s);
        else goDown(s);
      } else if (c.reverse && !(top && bottom)) {
        s.dir = -s.dir;
        if (s.dir === 1) goUp(s);
        else goDown(s);
      } else if (c.loop && s.n !== seamOf(c)) {
        backToSeam(s, c);
        s.ended = true;
      } else if (s.n > c.maxN) goDown(s);
      else if (s.n < c.minN) goUp(s);
      else s.ended = true;
    }
  }
  if (s.phase === 'spawn') {
    s.scale = outBack(Math.min(1, (s.vt - s.phaseStart) / c.birthMs));
    if (over(beatOf(c))) {
      finish(beatOf(c));
      s.phase = 'move';
      s.from = s.angles;
      s.to = evenly(s.n + 1);
    }
  }
  if (s.phase === 'move' || s.phase === 'moveback') {
    const e = EASINGS[c.easing](Math.min(1, (s.vt - s.phaseStart) / c.moveMs), c);
    s.angles = s.from.map((a, i) => a + (s.to[i] - a) * e);
    if (over(c.moveMs)) {
      finish(c.moveMs);
      s.angles = s.to;
      if (s.phase === 'move') {
        s.phase = 'hold';
        s.n += 1;
        s.ended = atSeam(s, c);
      } else s.phase = 'despawn';
    }
  }
  if (s.phase === 'despawn') {
    s.scale = outBack(1 - Math.min(1, (s.vt - s.phaseStart) / c.birthMs));
    if (over(beatOf(c))) {
      finish(beatOf(c));
      s.phase = 'hold';
      s.n -= 1;
      s.angles = evenly(s.n);
      s.ended = atSeam(s, c);
    }
  }
}

// The state in the words of the page's Lap: what a moment looks like.
export function look(s, c) {
  const standing = s.phase === 'hold';
  const at = s.vt - s.phaseStart;
  const life = beatOf(c) + c.moveMs; // from a point's birth to its place, or back
  const window = Math.min(c.fadeMs, life);
  const age = { spawn: at, move: beatOf(c) + at, moveback: life - at, despawn: beatOf(c) - at }[s.phase];
  return {
    phase: s.phase,
    dir: s.dir,
    angles: s.angles,
    newest: standing ? -1 : s.angles.length - 1,
    fade: standing || window <= 0 ? 1 : inOutCubic(Math.min(1, Math.max(0, age / window))),
    spawnScale: s.phase === 'spawn' || s.phase === 'despawn' ? s.scale : null,
  };
}
