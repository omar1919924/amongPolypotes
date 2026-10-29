// Leaky ball mission: the rules and the round state. No DOM here (see leakyBall.js), so it can be
// tested with plain node.
//
// A ball mostly full of water has a hole. The ball spins by itself and changes direction at random.
// Gravity comes from the real phone (tilt / turn it): the water sits on the side of the ball that
// faces the ground. When the hole is under the water surface, water leaks out, faster the deeper
// the hole is (Torricelli: speed ~ √depth). Keep the hole up!
//   no water left (MIN_WATER) -> lost ('empty')
//   DURATION_MS survived  -> won
//
// Angles are in radians, screen convention: 0 = right, π/2 = down.

export const RULES = {
  DURATION_MS: 20_000,
  START_WATER: 0.85, // share of the ball filled with water
  MIN_WATER: 0, // the ball is empty: the mission is lost
  LEAK: 0.8, // water lost per second with the hole at the very bottom of a full ball (× √depth)
  SPIN_MIN: 1.1, // rad/s, slowest spin
  SPIN_MAX: 2.6, // rad/s, fastest spin
  CHANGE_MIN_MS: 900, // the ball picks a new spin every 0.9 .. 2.2 s
  CHANGE_MAX_MS: 2200,
  SPIN_EASE: 2.5, // how fast the spin moves to the new one (per second)
  GRACE_MS: 500, // no water leaks during the first 0.5 s
  WARMUP_MS: 3000, // the first 3 s the ball spins slowly...
  WARMUP_SPEED: 0.3, // ...at 30 % of its speed, then speeds up over 1 s
};

// downAngle = where the real ground is when the round starts: the hole starts right opposite it,
// so it's on top whatever way the phone is held.
export function createRound(random = Math.random, downAngle = Math.PI / 2) {
  const round = {
    random,
    elapsed: 0,
    water: RULES.START_WATER,
    holeAngle: wrap(downAngle + Math.PI), // starts on top
    spin: 0, // current rad/s
    targetSpin: 0,
    changeIn: 0,
    leaking: 0, // current leak per second (0 when the hole is dry), for the view
    result: null, // null while playing, then { outcome: 'won' } or { outcome: 'lost', reason: 'empty' }
  };
  pickSpin(round);
  return round;
}

// Advances the round by dtMs. gravityAngle = where "down" is on the screen right now.
export function update(round, dtMs, gravityAngle) {
  if (round.result) return;
  const s = dtMs / 1000;
  round.elapsed += dtMs;

  // The ball's spin drifts toward a random target, which changes every second or two.
  round.changeIn -= dtMs;
  if (round.changeIn <= 0) pickSpin(round);
  round.spin += (round.targetSpin - round.spin) * Math.min(1, RULES.SPIN_EASE * s);
  round.holeAngle = wrap(round.holeAngle + round.spin * warmup(round.elapsed) * s);

  // Leak: how deep the hole is under the water surface.
  const depth = holeDepth(round.water, angleGap(round.holeAngle, gravityAngle));
  round.leaking = depth > 0 && round.elapsed > RULES.GRACE_MS ? RULES.LEAK * Math.sqrt(depth) : 0;
  round.water = Math.max(0, round.water - round.leaking * s);

  if (round.water <= RULES.MIN_WATER) round.result = { outcome: 'lost', reason: 'empty' };
  else if (round.elapsed >= RULES.DURATION_MS) round.result = { outcome: 'won' };
}

// Water fills the bottom of the ball (radius 1) up to a flat surface. Returns the half-angle θ of
// that water segment, seen from the center and measured from "down": the share of the disk below a
// chord at half-angle θ is (θ − sinθ·cosθ) / π.
export function waterHalfAngle(fill) {
  if (fill <= 0) return 0;
  if (fill >= 1) return Math.PI;
  let lo = 0;
  let hi = Math.PI;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if ((mid - Math.sin(mid) * Math.cos(mid)) / Math.PI < fill) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Depth of the hole under the surface (0..2, ball radius 1), or 0 if it's above the water.
// gap = angle between the hole and "down".
export function holeDepth(fill, gap) {
  const theta = waterHalfAngle(fill);
  return Math.max(0, Math.cos(gap) - Math.cos(theta));
}

// Smallest difference between two angles (0..π).
export function angleGap(a, b) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

// Spin multiplier: slow at the start, full speed one second after the warm-up.
export function warmup(elapsed) {
  if (elapsed <= RULES.WARMUP_MS) return RULES.WARMUP_SPEED;
  return Math.min(1, RULES.WARMUP_SPEED + ((elapsed - RULES.WARMUP_MS) / 1000) * (1 - RULES.WARMUP_SPEED));
}

function wrap(a) {
  return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

function pickSpin(round) {
  const r = round.random;
  const speed = RULES.SPIN_MIN + r() * (RULES.SPIN_MAX - RULES.SPIN_MIN);
  // Often reverses direction, so the player can't just follow one way.
  const dir = round.targetSpin === 0 ? (r() < 0.5 ? -1 : 1) : r() < 0.65 ? -Math.sign(round.targetSpin) : Math.sign(round.targetSpin);
  round.targetSpin = dir * speed;
  round.changeIn = RULES.CHANGE_MIN_MS + r() * (RULES.CHANGE_MAX_MS - RULES.CHANGE_MIN_MS);
}
