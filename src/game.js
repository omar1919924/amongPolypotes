// Game logic. No sockets or logging here, so it can be tested with plain node.

import { randomInt } from 'node:crypto';

export const MIN_PLAYERS = 2;

// 'lobby' = waiting for players, 'playing' = game in progress.
let state = 'lobby';
let imposterPlayerId = null;

export function getGameState() {
  return state;
}

// Can someone join right now? During a game, only people who were already
// in it may "join" again (e.g. after a refresh); newcomers are refused.
// Returns { ok: true } or { ok: false, error }.
export function canJoin(isAlreadyPlayer) {
  if (state === 'playing' && !isAlreadyPlayer) {
    return { ok: false, error: 'A game is in progress. Wait for the next one.' };
  }
  return { ok: true };
}

// Names can change in the lobby (e.g. to fix a typo), but are locked once the game starts.
export function canRename() {
  return state === 'lobby';
}

// Picks 1 random imposter among `players` and switches to 'playing'.
// Returns { ok: true, imposter } or { ok: false, error }.
export function startGame(players) {
  if (state === 'playing') {
    return { ok: false, error: 'The game has already started' };
  }
  if (players.length < MIN_PLAYERS) {
    return { ok: false, error: `Need at least ${MIN_PLAYERS} players (now ${players.length})` };
  }
  const imposter = players[randomInt(players.length)];
  imposterPlayerId = imposter.playerId;
  state = 'playing';
  return { ok: true, imposter };
}

export function getImposterId() {
  return imposterPlayerId;
}

// 'imposter' or 'crewmate', or null if no game has started yet.
export function getRoleOf(playerId) {
  if (!imposterPlayerId) return null;
  return playerId === imposterPlayerId ? 'imposter' : 'crewmate';
}
