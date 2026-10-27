// Player state. No sockets or logging here, so it can be tested with plain node.

const players = [];

// Returns a safe playerId string, or null if what the client sent is unusable.
export function cleanPlayerId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (!id || id.length > 64) return null;
  return id;
}

// Adds a player, or updates them if this playerId already joined (e.g. after a refresh).
// Returns the player, or null if the name is empty.
export function addPlayer(playerId, socketId, rawName) {
  const name = String(rawName ?? '').trim().slice(0, 20);
  if (!name) return null;

  const existing = players.find((p) => p.playerId === playerId);
  if (existing) {
    existing.name = name;
    existing.socketId = socketId;
    return existing;
  }

  const player = { playerId, socketId, name };
  players.push(player);
  return player;
}

// Returns a copy so callers can't change the list by accident.
export function getPlayers() {
  return [...players];
}

// What everyone is allowed to see: names only. playerIds stay private,
// otherwise someone could copy another player's ID and pretend to be them.
export function getPublicPlayerList() {
  return players.map((p) => ({ name: p.name }));
}
