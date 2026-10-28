// Who has a page open right now. No sockets here: sockets.js calls these on connect/disconnect.
// A count per playerId, because one player can have several tabs open.
// Not saved to the game file: after a restart nobody is connected until their page reconnects.

const connections = new Map(); // playerId -> number of open connections

export function markOnline(playerId) {
  connections.set(playerId, (connections.get(playerId) ?? 0) + 1);
}

export function markOffline(playerId) {
  const left = (connections.get(playerId) ?? 0) - 1;
  if (left > 0) connections.set(playerId, left);
  else connections.delete(playerId);
}

export function isOnline(playerId) {
  return connections.has(playerId);
}
