// Player state. No sockets or logging here, so it can be tested with plain node.

import { getBadges, nextFreeBadge } from './badges.js';

const players = [];

// Returns a safe playerId string, or null if what the client sent is unusable.
export function cleanPlayerId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (!id || id.length > 64) return null;
  return id;
}

// Adds a player, or updates them if this playerId already joined (e.g. after a refresh).
// A new player gets the next free printed badge; a returning player keeps theirs.
// With allowRename: false, a returning player keeps their old name.
// Returns { player } or { error }.
export function addPlayer(playerId, socketId, rawName, { allowRename = true } = {}) {
  const name = String(rawName ?? '').trim().slice(0, 20);
  if (!name) return { error: 'Please enter a name' };

  const existing = players.find((p) => p.playerId === playerId);
  if (existing) {
    if (allowRename) existing.name = name;
    existing.socketId = socketId;
    return { player: existing };
  }

  const badge = nextFreeBadge(new Set(players.map((p) => p.badgeNumber)));
  if (!badge) return { error: `All ${getBadges().length} badges are taken` };

  const player = { playerId, socketId, name, badgeNumber: badge.number, token: badge.token };
  players.push(player);
  return { player };
}

export function isPlayer(playerId) {
  return players.some((p) => p.playerId === playerId);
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
