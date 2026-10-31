// Fill the cup mission: the rules and the round state. No DOM here (see fillCup.js), so it can be
// tested with plain node.
//
// A bottle at the top pours water and moves left and right by itself, like a shaky hand. Drops
// fall from it; the player slides a cup along the bottom to catch them.
//   drop lands in the cup      -> the cup fills
//   drop misses                -> splash on the floor, lost
//   cup full                   -> won
//   DURATION_MS runs out       -> lost ('time')
//
// Positions are fractions of the board: x 0 (left) .. 1 (right), y 0 (top) .. 1 (bottom).

export const RULES = {
  DURATION_MS: 20_000,
  DROPS_PER_S: 60,
  FILL_PER_DROP: 1 / 600, // 600 drops fill the cup: 10 s of perfect catching
  BOTTLE_Y: 0.1, // where the drops leave the bottle
  CUP_Y: 0.84, // top of the cup (drops are caught here)
  CUP_WIDTH: 0.2,
  CUP_SPEED: 1.6, // board widths per second when moved with the keyboard
  FALL_START: 0.25, // drops start falling at this speed (heights per second)...
  GRAVITY: 1.8, // ...and speed up (heights per second²)
  INHERIT: 0.6, // drops keep this part of the bottle's sideways speed (the stream bends)
  BOTTLE_MIN_X: 0.1,
  BOTTLE_MAX_X: 0.9,
  MOVE_MIN_SPEED: 0.15, // bottle speed, board widths per second
  MOVE_MAX_SPEED: 0.6,
  CHANGE_MIN_MS: 600, // the bottle picks a new speed every 0.6 .. 1.8 s
  CHANGE_MAX_MS: 1800,
  EASE: 4, // how fast the bottle reaches its new speed (per second)
  WARMUP_MS: 2000, // the first 2 s the bottle moves at...
  WARMUP_SPEED: 0.35, // ...35 % of its speed
};

export function createRound(random = Math.random) {
  const round = {
    random,
    elapsed: 0,
    bottleX: 0.5,
    bottleSpeed: 0,
    targetSpeed: 0,
    changeIn: 0,
    cupX: 0.5, // center of the cup
    drops: [], // { x, y, vx, vy }
    splashes: [], // drops that just landed: { x, y, inCup } (the view animates them, then clears)
    toEmit: 0,
    fill: 0, // 0..1
    result: null, // null while playing, then { outcome: 'won' } or { outcome: 'lost', reason: 'time' }
  };
  pickMove(round);
  return round;
}

// The player moves the cup (x = center, 0..1).
export function setCup(round, x) {
  const half = RULES.CUP_WIDTH / 2;
  round.cupX = Math.min(1 - half, Math.max(half, x));
}

// Advances the round by dtMs.
export function update(round, dtMs) {
  if (round.result) return;
  const s = dtMs / 1000;
  round.elapsed += dtMs;

  // The bottle wanders.
  round.changeIn -= dtMs;
  if (round.changeIn <= 0) pickMove(round);
  round.bottleSpeed += (round.targetSpeed - round.bottleSpeed) * Math.min(1, RULES.EASE * s);
  const v = round.bottleSpeed * (round.elapsed < RULES.WARMUP_MS ? RULES.WARMUP_SPEED : 1);
  round.bottleX += v * s;
  if (round.bottleX < RULES.BOTTLE_MIN_X || round.bottleX > RULES.BOTTLE_MAX_X) {
    round.bottleX = Math.min(RULES.BOTTLE_MAX_X, Math.max(RULES.BOTTLE_MIN_X, round.bottleX));
    round.bottleSpeed = -round.bottleSpeed;
    round.targetSpeed = -round.targetSpeed;
  }

  // New drops leave the bottle.
  round.toEmit += RULES.DROPS_PER_S * s;
  while (round.toEmit >= 1) {
    round.toEmit -= 1;
    round.drops.push({
      x: round.bottleX + (round.random() - 0.5) * 0.01,
      y: RULES.BOTTLE_Y,
      vx: v * RULES.INHERIT,
      vy: RULES.FALL_START,
    });
  }

  // Drops fall; the ones reaching the cup line are caught or splash.
  const half = RULES.CUP_WIDTH / 2;
  const falling = [];
  for (const d of round.drops) {
    d.vy += RULES.GRAVITY * s;
    d.x += d.vx * s;
    d.y += d.vy * s;
    if (d.y < RULES.CUP_Y) {
      falling.push(d);
      continue;
    }
    const inCup = Math.abs(d.x - round.cupX) <= half;
    if (inCup) round.fill = Math.min(1, round.fill + RULES.FILL_PER_DROP);
    round.splashes.push({ x: d.x, y: RULES.CUP_Y, inCup });
  }
  round.drops = falling;

  if (round.fill >= 1) round.result = { outcome: 'won' };
  else if (round.elapsed >= RULES.DURATION_MS) round.result = { outcome: 'lost', reason: 'time' };
}

function pickMove(round) {
  const r = round.random;
  const speed = RULES.MOVE_MIN_SPEED + r() * (RULES.MOVE_MAX_SPEED - RULES.MOVE_MIN_SPEED);
  const prev = round.targetSpeed;
  // Often reverses, so the player can't just follow one way.
  const dir = prev === 0 ? (r() < 0.5 ? -1 : 1) : r() < 0.6 ? -Math.sign(prev) : Math.sign(prev);
  round.targetSpeed = dir * speed;
  round.changeIn = RULES.CHANGE_MIN_MS + r() * (RULES.CHANGE_MAX_MS - RULES.CHANGE_MIN_MS);
}
