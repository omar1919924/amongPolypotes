// Wave correction mission: the rules and the round state. No DOM here (see waveCorrection.js), so it
// can be tested with plain node.
//
// Two power coils each make a sine wave. The red coil is the reference (phase 0). The player moves
// the slider of the yellow coil. Its real phase = slider + a drift that wanders by itself, so the
// player has to keep correcting. When the two waves are 180° apart (opposite), their sum is zero:
// the output line is flat.
//   output too wavy (> SAFE)   -> the overload meter fills, faster the worse it is
//   output calm (≤ SAFE)       -> the overload meter drains
//   overload meter full        -> lost ('overload')
//   DURATION_MS survived       -> won
//
// Angles are in radians. Sliders go from 0 to 2π (0° .. 360°).

const TAU = Math.PI * 2;

export const RULES = {
  DURATION_MS: 20_000,
  SAFE: 0.15, // output (0..1) up to this is fine: the yellow coil ~17° off
  FLAT: 0.07, // output under this counts as perfectly flat (shown in green)
  OVERLOAD_RATE: 0.4, // overload per second × (output − SAFE)
  COOL_RATE: 0.08, // overload drained per second while the output is calm
  START_OUTPUT: 0.5, // each round starts at least this far off
  DRIFT_MAX: (80 * Math.PI) / 180, // drift stays within ±80°, so the right slider spot (180° − drift) stays on the track
  DRIFT_MIN_SPEED: 0.35, // rad/s (~20°/s)
  DRIFT_MAX_SPEED: 1.1, // rad/s (~63°/s)
  CHANGE_MIN_MS: 900, // the yellow coil picks a new drift every 0.9 .. 2.2 s
  CHANGE_MAX_MS: 2200,
  DRIFT_EASE: 2.5, // how fast the drift speed moves to the new one (per second)
  WARMUP_MS: 3000, // the first 3 s the coil drifts slowly...
  WARMUP_SPEED: 0.3, // ...at 30 % of their speed, then speed up over 1 s
};

export function createRound(random = Math.random) {
  const round = {
    random,
    elapsed: 0,
    sliders: [0], // the yellow coil, set by the player (0..2π)
    drift: [0],
    driftSpeed: [0],
    targetSpeed: [0],
    changeIn: [0],
    overload: 0, // 0..1
    output: 0, // 0..1, how wavy the sum is
    result: null, // null while playing, then { outcome: 'won' } or { outcome: 'lost', reason: 'overload' }
  };
  // Random slider, but clearly out of line.
  do {
    round.sliders = [random() * TAU];
  } while (output(phases(round)) < RULES.START_OUTPUT);
  pickDrift(round, 0);
  round.output = output(phases(round));
  return round;
}

// The player moves the slider (k = 0, the yellow coil). value in 0..2π.
export function setSlider(round, k, value) {
  round.sliders[k] = Math.min(TAU, Math.max(0, value));
}

// Advances the round by dtMs.
export function update(round, dtMs) {
  if (round.result) return;
  const s = dtMs / 1000;
  round.elapsed += dtMs;

  for (const k of [0]) {
    round.changeIn[k] -= dtMs;
    if (round.changeIn[k] <= 0) pickDrift(round, k);
    round.driftSpeed[k] += (round.targetSpeed[k] - round.driftSpeed[k]) * Math.min(1, RULES.DRIFT_EASE * s);
    round.drift[k] += round.driftSpeed[k] * warmup(round.elapsed) * s;
    // Bounce off the drift limits.
    if (Math.abs(round.drift[k]) > RULES.DRIFT_MAX) {
      round.drift[k] = Math.sign(round.drift[k]) * RULES.DRIFT_MAX;
      round.driftSpeed[k] = -round.driftSpeed[k];
      round.targetSpeed[k] = -round.targetSpeed[k];
    }
  }

  round.output = output(phases(round));
  if (round.output > RULES.SAFE) round.overload += RULES.OVERLOAD_RATE * (round.output - RULES.SAFE) * s;
  else round.overload -= RULES.COOL_RATE * s;
  round.overload = Math.min(1, Math.max(0, round.overload));

  if (round.overload >= 1) round.result = { outcome: 'lost', reason: 'overload' };
  else if (round.elapsed >= RULES.DURATION_MS) round.result = { outcome: 'won' };
}

// The real phases of the coils: [red, yellow].
export function phases(round) {
  return [0, round.sliders[0] + round.drift[0]];
}

// How wavy the sum of the unit sine waves is, 0 (flat) .. 1 (all in step).
// sin(t + a) + sin(t + b) is a sine wave with amplitude |e^ia + e^ib|.
export function output(ph) {
  let x = 0;
  let y = 0;
  for (const p of ph) {
    x += Math.cos(p);
    y += Math.sin(p);
  }
  return Math.hypot(x, y) / ph.length;
}

// Drift multiplier: slow at the start, full speed one second after the warm-up.
export function warmup(elapsed) {
  if (elapsed <= RULES.WARMUP_MS) return RULES.WARMUP_SPEED;
  return Math.min(1, RULES.WARMUP_SPEED + ((elapsed - RULES.WARMUP_MS) / 1000) * (1 - RULES.WARMUP_SPEED));
}

function pickDrift(round, k) {
  const r = round.random;
  const speed = RULES.DRIFT_MIN_SPEED + r() * (RULES.DRIFT_MAX_SPEED - RULES.DRIFT_MIN_SPEED);
  const prev = round.targetSpeed[k];
  // Often reverses, so the player can't just follow one way.
  const dir = prev === 0 ? (r() < 0.5 ? -1 : 1) : r() < 0.6 ? -Math.sign(prev) : Math.sign(prev);
  round.targetSpeed[k] = dir * speed;
  round.changeIn[k] = RULES.CHANGE_MIN_MS + r() * (RULES.CHANGE_MAX_MS - RULES.CHANGE_MIN_MS);
}
