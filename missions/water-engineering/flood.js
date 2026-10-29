// Flood mission: the map, the rules and the water simulation. No drawing here (see floodVillage.js),
// so it can be tested with plain node.
//
// A small village seen from above. Rain falls (mostly on the hills at the top) and the water runs
// downhill to the village. The player digs canals and builds dikes to send it to the river.
//   canal  -> the cell becomes a canal bed (lower than any land): water drops in and follows it
//   dike   -> the cell is raised: water goes around it
//   water sitting on a house fills its flood meter; full -> the house is flooded
//   MAX_FLOODED houses flooded -> lost ('flooded')
//   DURATION_MS over with fewer flooded houses -> won

export const RULES = {
  DURATION_MS: 20_000,
  STEP_MS: 50, // the simulation runs in fixed steps
  RAIN_PER_SEC: 3, // total water falling per second (in cell-depth units)
  HILL_RAIN: 0.65, // share of the rain that falls on the hills (rows above HILL_ROWS)
  HILL_ROWS: 6,
  FLOW: 0.22, // share of a height difference that moves to a neighbour per step
  SOAK_PER_SEC: 0.04, // depth the ground absorbs per second
  HOUSE_FILL_PER_SEC: 1.4, // flood meter speed per unit of water depth on the house
  HOUSE_WET: 0.04, // depth below this doesn't hurt a house
  MAX_FLOODED: 2,
  CANALS: 14,
  DIKES: 6,
  CANAL_BED: 0.5, // canal cells all sit at this height (land is 1 or more)
  DIKE_RAISE: 3,
};

// Ground heights from above. Digits = height, H = house (height 1), R = river (drains the water).
// The hills are at the top; the land slopes down into the village bowl at the bottom left.
// A low bank (one step higher) runs along the river, so water doesn't reach it on its own.
export const MAP = [
  '99888889R',
  '88777778R',
  '77666667R',
  '66555556R',
  '55444445R',
  '44333334R',
  '33222234R',
  '2H1H1234R',
  '21111234R',
  '2H1H1H34R',
  '21111234R',
  '22222334R',
  '33333444R',
];
export const COLS = MAP[0].length;
export const ROWS = MAP.length;

export const KIND = { LAND: 0, HOUSE: 1, RIVER: 2, CANAL: 3, DIKE: 4 };

export function createRound(random = Math.random) {
  const n = COLS * ROWS;
  const round = {
    random,
    heights: new Float32Array(n),
    ground: new Float32Array(n), // the original heights, for drawing the terrain
    water: new Float32Array(n),
    kinds: new Uint8Array(n),
    houses: [], // { col, row, level 0..1, flooded }
    canalsLeft: RULES.CANALS,
    dikesLeft: RULES.DIKES,
    elapsed: 0,
    stepLeft: 0, // time not yet simulated (less than one step)
    result: null, // null while playing, then { outcome: 'won' } or { outcome: 'lost', reason: 'flooded' }
  };
  MAP.forEach((line, row) => {
    [...line].forEach((ch, col) => {
      const i = row * COLS + col;
      if (ch === 'R') {
        round.kinds[i] = KIND.RIVER;
        round.heights[i] = 0;
      } else if (ch === 'H') {
        round.kinds[i] = KIND.HOUSE;
        round.heights[i] = 1;
        round.houses.push({ col, row, level: 0, flooded: false });
      } else {
        round.heights[i] = Number(ch);
      }
      round.ground[i] = round.heights[i];
    });
  });
  return round;
}

export function index(col, row) {
  return col >= 0 && col < COLS && row >= 0 && row < ROWS ? row * COLS + col : -1;
}

export function floodedCount(round) {
  return round.houses.filter((h) => h.flooded).length;
}

// Digs a canal on a land cell. Returns true if done.
export function dig(round, col, row) {
  const i = index(col, row);
  if (round.result || i < 0 || round.kinds[i] !== KIND.LAND || round.canalsLeft <= 0) return false;
  round.kinds[i] = KIND.CANAL;
  round.heights[i] = RULES.CANAL_BED;
  round.canalsLeft--;
  return true;
}

// Builds a dike on a land cell. Returns true if done.
export function build(round, col, row) {
  const i = index(col, row);
  if (round.result || i < 0 || round.kinds[i] !== KIND.LAND || round.dikesLeft <= 0) return false;
  round.kinds[i] = KIND.DIKE;
  round.heights[i] += RULES.DIKE_RAISE;
  round.dikesLeft--;
  return true;
}

// Advances the round by dtMs. Returns the events: { type: 'houseFlooded', house }.
export function update(round, dtMs) {
  const events = [];
  if (round.result) return events;
  round.stepLeft += dtMs;
  while (round.stepLeft >= RULES.STEP_MS && !round.result) {
    round.stepLeft -= RULES.STEP_MS;
    round.elapsed += RULES.STEP_MS;
    step(round, RULES.STEP_MS / 1000, events);
    if (floodedCount(round) >= RULES.MAX_FLOODED) round.result = { outcome: 'lost', reason: 'flooded' };
    else if (round.elapsed >= RULES.DURATION_MS) round.result = { outcome: 'won' };
  }
  return events;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function step(round, s, events) {
  const { heights, water, kinds, random } = round;
  const n = water.length;

  // Rain: a few drops per step, most of them on the hills.
  const drops = 6;
  const amount = (RULES.RAIN_PER_SEC * s) / drops;
  for (let d = 0; d < drops; d++) {
    const onHills = random() < RULES.HILL_RAIN;
    const row = onHills ? Math.floor(random() * RULES.HILL_ROWS) : Math.floor(random() * ROWS);
    const col = Math.floor(random() * COLS);
    const i = row * COLS + col;
    if (kinds[i] !== KIND.RIVER) water[i] += amount;
  }

  // Flow: each cell sends water to its lower neighbours (surface = ground + water).
  const delta = new Float32Array(n);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = row * COLS + col;
      const w = water[i];
      if (w <= 0) continue;
      const surface = heights[i] + w;
      let want = 0;
      const gives = [];
      for (const [dx, dy] of DIRS) {
        const j = index(col + dx, row + dy);
        if (j < 0) continue; // the map edge is a wall
        const diff = surface - (heights[j] + water[j]);
        if (diff > 0) {
          const g = diff * RULES.FLOW;
          gives.push([j, g]);
          want += g;
        }
      }
      if (want === 0) continue;
      const scale = want > w ? w / want : 1; // can't give more than it has
      for (const [j, g] of gives) {
        delta[j] += g * scale;
        delta[i] -= g * scale;
      }
    }
  }

  const soak = RULES.SOAK_PER_SEC * s;
  for (let i = 0; i < n; i++) {
    let w = water[i] + delta[i];
    if (kinds[i] === KIND.RIVER) w = 0; // the river carries it away
    else if (kinds[i] !== KIND.CANAL) w -= soak;
    water[i] = w > 0 ? w : 0;
  }

  // Houses: water on them fills the flood meter.
  for (const h of round.houses) {
    if (h.flooded) continue;
    const depth = water[h.row * COLS + h.col];
    if (depth > RULES.HOUSE_WET) {
      h.level = Math.min(1, h.level + (depth - RULES.HOUSE_WET) * RULES.HOUSE_FILL_PER_SEC * s);
      if (h.level >= 1) {
        h.flooded = true;
        events.push({ type: 'houseFlooded', house: h });
      }
    }
  }
}
