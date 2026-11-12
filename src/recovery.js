// G3: a phone that lost its playerId (new browser, private tab, new ngrok link…) gets it back
// by scanning its badge, once the host accepts. No sockets here.
// Only for living players in the current game whose own page isn't connected: otherwise
// anyone could scan someone's badge (they're worn openly) and see that player's role.

import { randomUUID } from 'node:crypto';
import { getPlayers, findPlayerByToken, changePlayerId } from './players.js';
import { getGameState, isAlive, changeGamePlayerId } from './game.js';
import { changeMeetingPlayerId } from './meeting.js';
import { isOnline } from './presence.js';

const requests = new Map(); // playerId asked for -> socket.id of the phone asking
// playerIds given up by an accepted recovery: the old phone must not get back in with them.
// Not saved: after a restart an old phone is just an unknown phone, which is still safe.
const retired = new Set();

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

// The host accepted. The player gets a brand-new playerId (one badge = one phone): the old phone
// keeps the old ID, which the server forgets. Returns { ok: true, player, socketId, newId }
// (socketId = the phone to send newId to) or { ok: false, error }.
export function approveRecovery(badgeNumber) {
  const player = getPlayers().find((p) => p.badgeNumber === Number(badgeNumber));
  const socketId = player && requests.get(player.playerId);
  if (!socketId) return { ok: false, error: 'No pending request for this badge' };
  requests.delete(player.playerId);
  // Things may have changed since the request (the old phone came back, the player was killed).
  if (!isAlive(player.playerId)) return { ok: false, error: `${player.name} can't come back` };
  if (isOnline(player.playerId)) return { ok: false, error: `${player.name} is connected again` };
  const oldId = player.playerId;
  const newId = randomUUID();
  changePlayerId(oldId, newId);
  changeGamePlayerId(oldId, newId);
  changeMeetingPlayerId(oldId, newId);
  retired.add(oldId);
  return { ok: true, player, socketId, newId };
}

// True if this playerId was given up by an accepted recovery (its badge is on another phone now).
export function isRetired(playerId) {
  return retired.has(playerId);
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
  retired.clear();
}
