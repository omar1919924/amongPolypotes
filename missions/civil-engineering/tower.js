// Tower mission: the rules and the round state. No drawing here (see stackTower.js),
// so it can be tested with plain node.
//
// The crane carries a floor left and right above the tower; tap to drop it.
//   the part hanging over the edge is cut off and falls -> the next floors are narrower
//   dropped almost exactly on top ("perfect")           -> no cut, snaps in place
//   misses the tower completely                         -> lost ('missed')
//   FLOORS_TO_WIN floors built                          -> won
//   not finished after DURATION_MS                      -> lost ('timeout')
//
// Positions and widths are fractions of the board width (0 = left edge, 1 = right edge).

export const RULES = {
  FLOORS_TO_WIN: 12,
  START_WIDTH: 0.5,
  PERFECT: 0.008, // offset under 0.8 % of the board width counts as perfect
  SPEED_START: 0.8, // board widths per second
  SPEED_PER_FLOOR: 0.1, // a bit faster with each floor
  DURATION_MS: 15_000, // time to build the whole tower (starts when the round is created)
};

export function createRound() {
  const base = { x: (1 - RULES.START_WIDTH) / 2, w: RULES.START_WIDTH };
  const round = {
    floors: [base], // floors[0] is the foundation, already built
    moving: null, // { x, w, dir } the floor on the crane
    perfectStreak: 0,
    elapsed: 0,
    result: null, // null while playing, then { outcome: 'won' } or { outcome: 'lost', reason: 'missed' | 'timeout' }
  };
  nextFloor(round);
  return round;
}

// Number of floors built on top of the foundation.
export function built(round) {
  return round.floors.length - 1;
}

export function speed(round) {
  return RULES.SPEED_START + RULES.SPEED_PER_FLOOR * built(round);
}

// Runs the clock and moves the floor on the crane by dtMs; it bounces off the board edges.
// Returns { type: 'timeout' } when time runs out, otherwise null.
export function update(round, dtMs) {
  if (round.result) return null;
  round.elapsed += dtMs;
  if (round.elapsed >= RULES.DURATION_MS) {
    round.result = { outcome: 'lost', reason: 'timeout' };
    round.moving = null;
    return { type: 'timeout' };
  }
  const m = round.moving;
  if (!m) return null;
  m.x += m.dir * speed(round) * (dtMs / 1000);
  const maxX = 1 - m.w;
  if (m.x > maxX) {
    m.x = maxX - (m.x - maxX);
    m.dir = -1;
  } else if (m.x < 0) {
    m.x = -m.x;
    m.dir = 1;
  }
  return null;
}

// Drops the floor on the crane. Returns what happened:
//   { type: 'perfect', floor }
//   { type: 'cut', floor, cut: { x, w } }   (cut = the piece that falls)
//   { type: 'miss', piece: { x, w } }
export function drop(round) {
  const m = round.moving;
  if (round.result || !m) return null;
  const top = round.floors[round.floors.length - 1];
  round.moving = null;

  const left = Math.max(m.x, top.x);
  const right = Math.min(m.x + m.w, top.x + top.w);
  if (right - left <= 0) {
    round.perfectStreak = 0;
    round.result = { outcome: 'lost', reason: 'missed' };
    return { type: 'miss', piece: { x: m.x, w: m.w } };
  }

  let event;
  if (Math.abs(m.x - top.x) <= RULES.PERFECT) {
    const floor = { x: top.x, w: top.w };
    round.floors.push(floor);
    round.perfectStreak++;
    event = { type: 'perfect', floor, streak: round.perfectStreak };
  } else {
    const floor = { x: left, w: right - left };
    const cut = m.x < top.x ? { x: m.x, w: top.x - m.x } : { x: right, w: m.x + m.w - right };
    round.floors.push(floor);
    round.perfectStreak = 0;
    event = { type: 'cut', floor, cut };
  }

  if (built(round) >= RULES.FLOORS_TO_WIN) round.result = { outcome: 'won' };
  else nextFloor(round);
  return event;
}

// The next floor comes from alternating sides, as wide as the top of the tower.
function nextFloor(round) {
  const top = round.floors[round.floors.length - 1];
  const fromLeft = built(round) % 2 === 0;
  round.moving = { x: fromLeft ? 0 : 1 - top.w, w: top.w, dir: fromLeft ? 1 : -1 };
}
