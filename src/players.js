// Player state. No sockets or logging here, so it can be tested with plain node.

import { createHash, randomBytes } from 'node:crypto';
import { findBadgeByToken } from './badges.js';

// K6: the host page names a player (make imposter, later kick / kill) by a "handle": a one-way hash of
// the private playerId, salted per server run. The host can use it but can't turn it back into the id.
const handleSalt = randomBytes(8).toString('hex');
export function hostHandle(playerId) {
  return createHash('sha256').update(handleSalt + playerId).digest('hex').slice(0, 10);
}

// The playerId behind a handle, or null (the player left, or the server restarted since).
export function findPlayerIdByHandle(handle) {
  if (typeof handle !== 'string') return null;
  return players.find((p) => hostHandle(p.playerId) === handle)?.playerId ?? null;
}

// Each player: { playerId, socketId, name, badgeNumber, token, deviceKey }.
// deviceKey = the one browser allowed to be this player (see checkDevice).
// badgeNumber/token stay null until the player scans a badge ("ready").
const players = [];

// Returns a safe playerId string, or null if what the client sent is unusable.
export function cleanPlayerId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (!id || id.length > 64) return null;
  return id;
}

// Adds a player, or updates them if this playerId already joined (e.g. after a refresh).
// With allowRename: false, a returning player keeps their old name.
// Returns { player } or { error }.
export function addPlayer(playerId, socketId, rawName, { allowRename = true, deviceKey = null } = {}) {
  const name = String(rawName ?? '').trim().slice(0, 20);
  if (!name) return { error: 'Please enter a name' };

  const existing = players.find((p) => p.playerId === playerId);
  if (existing) {
    if (allowRename) existing.name = name;
    existing.socketId = socketId;
    return { player: existing };
  }

  const player = { playerId, socketId, name, badgeNumber: null, token: null, deviceKey };
  players.push(player);
  return { player };
}

// The player scanned a badge: the first badge they scan becomes theirs, for good.
// Returns { player, badge, already } or { error }.
export function claimBadge(playerId, rawToken) {
  const player = players.find((p) => p.playerId === playerId);
  if (!player) return { error: 'Join with your name first' };

  const badge = findBadgeByToken(typeof rawToken === 'string' ? rawToken.trim() : '');
  if (!badge) return { error: 'This QR code is not a game badge' };

  if (player.token) {
    if (player.token === badge.token) return { player, badge, already: true };
    return { error: `You already have badge #${player.badgeNumber}` };
  }

  if (players.some((p) => p.token === badge.token)) {
    return { error: `Badge #${badge.number} already belongs to someone else` };
  }

  player.badgeNumber = badge.number;
  player.token = badge.token;
  return { player, badge, already: false };
}

// The player wearing the badge with this token, or null.
export function findPlayerByToken(token) {
  if (typeof token !== 'string' || !token) return null;
  return players.find((p) => p.token === token) ?? null;
}

export function isReady(player) {
  return player.token !== null;
}

// A copy of this player's own info, or null if unknown. (Copy: callers can't change the state.)
export function getPlayer(playerId) {
  const p = players.find((pl) => pl.playerId === playerId);
  return p ? { name: p.name, badgeNumber: p.badgeNumber } : null;
}

// G3: a recovery moved this player to a new phone, which gets a new playerId.
// Returns true if the player was found.
export function changePlayerId(oldId, newId) {
  const player = players.find((p) => p.playerId === oldId);
  if (!player) return false;
  player.playerId = newId;
  player.socketId = null;
  // Only the phone that asked knows newId, so the first device to connect with it is that phone.
  player.deviceKey = null;
  return true;
}

// One player = one device. Each browser sends its own deviceKey (kept in its localStorage);
// the player is locked to the first device seen. Returns { ok, locked }:
// ok false = another device is using this playerId; locked true = just locked (save it).
export function checkDevice(playerId, deviceKey) {
  const player = players.find((p) => p.playerId === playerId);
  if (!player) return { ok: true, locked: false }; // not a player yet: locked when they join
  if (!player.deviceKey) {
    if (!deviceKey) return { ok: true, locked: false }; // old page without a key: lock on its reload
    player.deviceKey = deviceKey;
    return { ok: true, locked: true };
  }
  return { ok: player.deviceKey === deviceKey, locked: false };
}

export function isPlayer(playerId) {
  return players.some((p) => p.playerId === playerId);
}

// Returns a copy so callers can't change the list by accident.
export function getPlayers() {
  return [...players];
}

export function getReadyPlayers() {
  return players.filter(isReady);
}

// G2: what goes in the save file. socketId is left out: it means nothing after a restart.
export function exportPlayers() {
  return players.map(({ playerId, name, badgeNumber, token, deviceKey }) => ({
    playerId,
    name,
    badgeNumber,
    token,
    deviceKey,
  }));
}

// G2: put back the players from the save file.
export function importPlayers(list) {
  players.length = 0;
  for (const p of list ?? []) {
    players.push({
      playerId: p.playerId,
      socketId: null,
      name: p.name,
      badgeNumber: p.badgeNumber ?? null,
      token: p.token ?? null,
      deviceKey: p.deviceKey ?? null,
    });
  }
}

// K9: the host banned this player from the lobby. Their badge is free again (it went with the record).
// Returns { playerId, name, deviceKey } of who was removed, or null.
export function removePlayer(playerId) {
  const i = players.findIndex((p) => p.playerId === playerId);
  if (i === -1) return null;
  const [p] = players.splice(i, 1);
  return { playerId: p.playerId, name: p.name, deviceKey: p.deviceKey };
}

// H4: the host ended the game. Everyone joins again (and scans a badge again) for the next one.
export function clearPlayers() {
  players.length = 0;
}

// H5: new game with the same players: everyone keeps their name but scans a badge again.
export function clearBadges() {
  for (const p of players) {
    p.badgeNumber = null;
    p.token = null;
  }
}

// What everyone is allowed to see: names only. playerIds stay private,
// otherwise someone could copy another player's ID and pretend to be them.
export function getPublicPlayerList() {
  return players.map((p) => ({ name: p.name }));
}

// What the host sees: who still has to scan a badge, and who is ready (handle = see hostHandle).
export function getHostLobby() {
  return {
    waiting: players.filter((p) => !isReady(p)).map((p) => ({ name: p.name, handle: hostHandle(p.playerId) })),
    ready: players
      .filter(isReady)
      .sort((a, b) => a.badgeNumber - b.badgeNumber)
      .map((p) => ({ name: p.name, badgeNumber: p.badgeNumber, handle: hostHandle(p.playerId) })),
  };
}
