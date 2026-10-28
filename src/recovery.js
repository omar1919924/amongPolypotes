// G3: a phone that lost its playerId (new browser, private tab, new ngrok link…) gets it back
// by scanning its badge, once the host accepts. No sockets here.
// Only for living players in the current game whose own page isn't connected: otherwise
// anyone could scan someone's badge (they're worn openly) and see that player's role.

import { getPlayers, findPlayerByToken } from './players.js';
import { getGameState, isAlive } from './game.js';
import { isOnline } from './presence.js';

const requests = new Map(); // playerId asked for -> socket.id of the phone asking

// Returns { ok: true, player } or { ok: false, error }.
export function requestRecovery(rawToken, socketId) {
  if (getGameState() !== 'playing') {
    return { ok: false, error: 'No game in progress: just join with your name' };
  }
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  const player = findPlayerByToken(token);
  if (!player) return { ok: false, error: 'This badge is not in the game' };
  if (!isAlive(player.playerId)) return { ok: false, error: `Badge #${player.badgeNumber} can't come back` };
  if (isOnline(player.playerId)) {
    return { ok: false, error: `Badge #${player.badgeNumber} is already connected on another phone` };
  }
  requests.set(player.playerId, socketId); // a newer request replaces an older one
  return { ok: true, player };
}

// The host accepted. Returns { ok: true, player, socketId } (the phone to send the identity to)
// or { ok: false, error }.
export function approveRecovery(badgeNumber) {
  const player = getPlayers().find((p) => p.badgeNumber === Number(badgeNumber));
  const socketId = player && requests.get(player.playerId);
  if (!socketId) return { ok: false, error: 'No pending request for this badge' };
  requests.delete(player.playerId);
  // Things may have changed since the request (the old phone came back, the player was killed).
  if (!isAlive(player.playerId)) return { ok: false, error: `${player.name} can't come back` };
  if (isOnline(player.playerId)) return { ok: false, error: `${player.name} is connected again` };
  return { ok: true, player, socketId };
}

export function hasRequest(playerId) {
  return requests.has(playerId);
}

// The phone that asked closed its page: its request goes away.
// Returns true if something was removed.
export function dropRequestsFrom(socketId) {
  let removed = false;
  for (const [playerId, sid] of requests) {
    if (sid === socketId) {
      requests.delete(playerId);
      removed = true;
    }
  }
  return removed;
}

export function clearRecoveries() {
  requests.clear();
}
