// Game logic. No sockets or logging here, so it can be tested with plain node.

import { randomInt } from 'node:crypto';

// 1 imposter + at least 2 crewmates: with only 1 crewmate the imposter would win at once (H2).
export const MIN_PLAYERS = 3;

// Time the imposter must wait between two kills. Set KILL_COOLDOWN_SECONDS to change it
// (e.g. 5 while testing).
export const KILL_COOLDOWN_MS = (Number(process.env.KILL_COOLDOWN_SECONDS) || 30) * 1000;

// 'lobby' = waiting for players, 'playing' = game in progress, 'over' = game ended (H2),
// until the host presses "End game" (H4), which goes back to an empty lobby.
let state = 'lobby';
let result = null; // once over: { winner: 'imposter' | 'crewmates', reason }
let imposterPlayerId = null;
let participants = new Set(); // playerIds of who is in the current game
let dead = new Set(); // playerIds killed in the current game
let lastKillAt = null; // time (ms) of the last kill in the current game, or null

export function getGameState() {
  return state;
}

// Can someone join right now? During (or right after) a game, only people who were already
// in it may "join" again (e.g. after a refresh); newcomers are refused.
// Returns { ok: true } or { ok: false, error }.
export function canJoin(isAlreadyPlayer) {
  if (state !== 'lobby' && !isAlreadyPlayer) {
    const error = state === 'over' ? 'The game just ended. Wait for the next one.' : 'A game is in progress. Wait for the next one.';
    return { ok: false, error };
  }
  return { ok: true };
}

// Names can change in the lobby (e.g. to fix a typo), but are locked once the game starts.
export function canRename() {
  return state === 'lobby';
}

// Badges are scanned in the lobby, before the game. Returns { ok: true } or { ok: false, error }.
export function canClaimBadge() {
  if (state !== 'lobby') {
    return { ok: false, error: 'Badges are scanned in the lobby, before the next game.' };
  }
  return { ok: true };
}

// Starts the game with `players` (the ready ones): picks 1 random imposter.
// Returns { ok: true, imposter } or { ok: false, error }.
export function startGame(players) {
  if (state === 'playing') {
    return { ok: false, error: 'The game has already started' };
  }
  if (state === 'over') {
    return { ok: false, error: 'The last game is over: press "End game" first' };
  }
  if (players.length < MIN_PLAYERS) {
    return {
      ok: false,
      error: `Need at least ${MIN_PLAYERS} ready players (now ${players.length})`,
    };
  }
  const imposter = players[randomInt(players.length)];
  imposterPlayerId = imposter.playerId;
  participants = new Set(players.map((p) => p.playerId));
  dead = new Set();
  lastKillAt = null;
  result = null;
  state = 'playing';
  return { ok: true, imposter };
}

// H2: call after something that can end the game (a kill). If it ends, the state becomes
// 'over' and the result is returned: { winner, reason }. Otherwise null.
// Rule: the imposter wins when only one crewmate is left (one against one).
// Later: crewmates win by finishing the missions; the imposter wins when the time runs out.
export function checkGameOver() {
  if (state !== 'playing') return null;
  if (countAliveCrewmates().alive <= 1) {
    state = 'over';
    result = { winner: 'imposter', reason: 'Only one crewmate is left' };
    return result;
  }
  return null;
}

// H4: the host ended the game (at any time, or after game over): back to an empty lobby.
export function resetGame() {
  state = 'lobby';
  result = null;
  imposterPlayerId = null;
  participants = new Set();
  dead = new Set();
  lastKillAt = null;
}

// { winner, reason } once the game is over, otherwise null.
export function getResult() {
  return result;
}

export function getImposterId() {
  return imposterPlayerId;
}

// In the current game (alive or dead).
export function isParticipant(playerId) {
  return participants.has(playerId);
}

export function isAlive(playerId) {
  return participants.has(playerId) && !dead.has(playerId);
}

// Killed in the current game (stays true until the next game starts).
export function isDead(playerId) {
  return dead.has(playerId);
}

// H1: crewmates still alive in the current game. total = crewmates at the start.
// Returns { alive, total } (both 0 in the lobby).
export function countAliveCrewmates() {
  let alive = 0;
  let total = 0;
  for (const id of participants) {
    if (id === imposterPlayerId) continue;
    total++;
    if (!dead.has(id)) alive++;
  }
  return { alive, total };
}

// Milliseconds left before the imposter may kill again (0 = ready).
export function cooldownLeftMs(now = Date.now()) {
  if (lastKillAt === null) return 0;
  return Math.max(0, lastKillAt + KILL_COOLDOWN_MS - now);
}

// A player scanned a QR code during the game. `target` is the player whose badge it is
// (or null if the QR isn't a known badge). If it's a valid kill, the target is marked dead
// and the kill cooldown starts. `now` can be passed in for tests.
// Returns { ok: true } or { ok: false, error, cooldownLeftMs? }.
export function tryKill(scannerId, target, now = Date.now()) {
  if (state === 'over') return { ok: false, error: 'The game is over' };
  if (state !== 'playing') return { ok: false, error: 'No game in progress' };
  if (!isAlive(scannerId)) return { ok: false, error: "You can't do that: you're not alive in this game" };
  // Crewmates will scan mission QR codes (not built yet); they can never kill.
  if (scannerId !== imposterPlayerId) return { ok: false, error: 'Nothing to do with this QR code' };

  if (!target || !participants.has(target.playerId)) return { ok: false, error: 'QR code not recognized' };
  if (target.playerId === scannerId) return { ok: false, error: "That's your own badge" };
  if (dead.has(target.playerId)) return { ok: false, error: `${target.name} is already dead` };

  const left = cooldownLeftMs(now);
  if (left > 0) {
    return { ok: false, error: `Kill cooldown: wait ${Math.ceil(left / 1000)}s`, cooldownLeftMs: left };
  }

  dead.add(target.playerId);
  lastKillAt = now;
  return { ok: true };
}

// G2: what goes in the save file (Sets become arrays for JSON).
export function exportGame() {
  return {
    state,
    imposterPlayerId,
    participants: [...participants],
    dead: [...dead],
    lastKillAt, // a clock time, so the cooldown keeps running through a restart
    result,
  };
}

// G2: put back the game from the save file.
export function importGame(data) {
  state = ['playing', 'over'].includes(data?.state) ? data.state : 'lobby';
  result = data?.result ?? null;
  imposterPlayerId = data?.imposterPlayerId ?? null;
  participants = new Set(data?.participants ?? []);
  dead = new Set(data?.dead ?? []);
  lastKillAt = data?.lastKillAt ?? null;
}

// 'imposter' or 'crewmate' for someone in the current game, otherwise null.
export function getRoleOf(playerId) {
  if (!participants.has(playerId)) return null;
  return playerId === imposterPlayerId ? 'imposter' : 'crewmate';
}
