// Antivirus mission: the rules and the round state. No drawing here (see antivirus.js),
// so it can be tested with plain node.
//
// The PC is in the middle; packets fly in from every direction (an angle around it).
// Viruses (red) must be tapped; safe files (green) must be let through.
//   virus reaches the PC  -> PC health -10, user happiness -5, and every virus gets 10% faster
//   safe file deleted     -> user happiness -20
//   either bar at 0       -> lost ('hacked' or 'unhappy')
//   hold on for DURATION  -> won

export const RULES = {
  DURATION_MS: 20_000,
  VIRUS_PC_DAMAGE: 10,
  VIRUS_USER_DAMAGE: 5,
  SAFE_DELETE_DAMAGE: 20,
  VIRUS_CHANCE: 0.6,
  // Same pace for the whole round (it was the pace of the last 5 s of the old ramp).
  SPAWN_EVERY_MS: 300, // a new packet every 0.3 s
  TRAVEL_MS: 1550, // time for a packet to go from the screen edge to the PC
  MIN_GAP: 0.5, // radians: a new packet doesn't start right next to one that just appeared
  // Each virus that reaches the PC makes all viruses (on screen and to come) faster by 10 % of
  // their normal speed: 3 breaches → 130 %. Safe files keep their speed.
  VIRUS_SPEEDUP_PER_BREACH: 0.1,
};

export function createRound(random = Math.random) {
  return {
    random,
    elapsed: 0,
    pc: 100,
    user: 100,
    virusSpeed: 1, // 1 = normal; grows with each virus that gets through
    packets: [], // { id, kind: 'virus' | 'safe', angle (radians), progress 0..1, travelMs, wobble }
    nextId: 1,
    spawnIn: 400, // first packet comes quickly
    result: null, // null while playing, then { outcome: 'won' } or { outcome: 'lost', reason }
    events: [], // what happened since the last update, for the view's effects
  };
}


// Advances the round by dtMs. Returns the events of this step.
export function update(round, dtMs) {
  round.events = [];
  if (round.result) return round.events;
  round.elapsed += dtMs;

  // New packets
  round.spawnIn -= dtMs;
  while (round.spawnIn <= 0) {
    spawn(round);
    round.spawnIn += RULES.SPAWN_EVERY_MS;
  }

  // Move packets; the ones reaching the PC are delivered
  for (const p of round.packets) {
    p.progress += (dtMs / p.travelMs) * (p.kind === 'virus' ? round.virusSpeed : 1);
  }
  for (const p of round.packets.filter((pk) => pk.progress >= 1)) {
    remove(round, p.id);
    if (p.kind === 'virus') {
      round.pc = Math.max(0, round.pc - RULES.VIRUS_PC_DAMAGE);
      round.user = Math.max(0, round.user - RULES.VIRUS_USER_DAMAGE);
      round.virusSpeed += RULES.VIRUS_SPEEDUP_PER_BREACH;
      round.events.push({ type: 'breach', packet: p });
    } else {
      round.events.push({ type: 'delivered', packet: p });
    }
  }

  checkEnd(round);
  return round.events;
}

// The player tapped a packet. Returns the event, or null if it was already gone.
export function tapPacket(round, id) {
  if (round.result) return null;
  const p = round.packets.find((pk) => pk.id === id);
  if (!p) return null;
  remove(round, id);
  let event;
  if (p.kind === 'virus') {
    event = { type: 'killed', packet: p };
  } else {
    round.user = Math.max(0, round.user - RULES.SAFE_DELETE_DAMAGE);
    event = { type: 'safeDeleted', packet: p };
  }
  round.events.push(event);
  checkEnd(round);
  return event;
}

function spawn(round) {
  const r = round.random;
  // Any direction, but not right on top of a packet that just appeared (a few tries).
  const fresh = round.packets.filter((p) => p.progress < 0.2);
  let angle = r() * Math.PI * 2;
  for (let i = 0; i < 8 && fresh.some((p) => angleGap(p.angle, angle) < RULES.MIN_GAP); i++) {
    angle = r() * Math.PI * 2;
  }
  round.packets.push({
    id: round.nextId++,
    kind: r() < RULES.VIRUS_CHANCE ? 'virus' : 'safe',
    angle,
    progress: 0,
    travelMs: RULES.TRAVEL_MS * (0.9 + r() * 0.2), // a bit of variety
    wobble: r() * Math.PI * 2,
  });
}

// Smallest difference between two angles (0..π).
function angleGap(a, b) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

function remove(round, id) {
  round.packets = round.packets.filter((p) => p.id !== id);
}

// PC first: if both hit 0 at once, the hack is the reason.
function checkEnd(round) {
  if (round.result) return;
  if (round.pc <= 0) round.result = { outcome: 'lost', reason: 'hacked' };
  else if (round.user <= 0) round.result = { outcome: 'lost', reason: 'unhappy' };
  else if (round.elapsed >= RULES.DURATION_MS) round.result = { outcome: 'won' };
}
