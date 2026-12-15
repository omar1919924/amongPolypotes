// K7: the host's controls over a running game: give more time, pause and resume. K8: kill and revive.
// No sockets here, so it can be tested with plain node (the socket side is src/hostControlSockets.js).
// A host pause works like an emergency meeting for the game (src/game.js: clock stopped, no kills,
// no missions, kill cooldowns frozen), but there is no vote and only the host can end it.

import { getGameState, getPauseReason, hostKill, pauseGame, resumeGame, revive } from './game.js';
import { addTime } from './clock.js';

export const MAX_ADD_MINUTES = 30;

const MEETING_REFUSAL = { ok: false, error: 'An emergency meeting is in progress: wait for it to end' };

function notPlaying() {
  return { ok: false, error: getGameState() === 'over' ? 'The game is over' : 'No game in progress' };
}

// +minutes on the game clock (the host page has +1 and +5). Works while paused or during a meeting too.
// Returns { ok: true } or { ok: false, error }.
export function addMinutes(minutes) {
  if (getGameState() !== 'playing') return notPlaying();
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_ADD_MINUTES) {
    return { ok: false, error: `Add between 1 and ${MAX_ADD_MINUTES} minutes` };
  }
  addTime(minutes * 60 * 1000);
  return { ok: true };
}

// The host freezes the game. Refused during an emergency meeting (the game is already frozen and the
// meeting has its own timer). Returns { ok: true } or { ok: false, error }.
export function hostPause(now = Date.now()) {
  if (getGameState() !== 'playing') return notPlaying();
  const reason = getPauseReason();
  if (reason === 'host') return { ok: false, error: 'The game is already paused' };
  if (reason === 'meeting') return MEETING_REFUSAL;
  pauseGame(now, 'host');
  return { ok: true };
}

// The game goes on where it was. Returns { ok: true } or { ok: false, error }.
export function hostResume(now = Date.now()) {
  if (getGameState() !== 'playing') return notPlaying();
  if (getPauseReason() !== 'host') return { ok: false, error: 'The game is not paused' };
  resumeGame(now, 'host');
  return { ok: true };
}

// K8: the host kills / revives a player (playerId). Refused during an emergency meeting: the vote table
// and who may vote are fixed for it. Fine during a host pause (a good moment to fix things).
// Returns what hostKill / revive in src/game.js return.
export function hostKillPlayer(playerId) {
  return getPauseReason() === 'meeting' ? MEETING_REFUSAL : hostKill(playerId);
}

export function hostRevivePlayer(playerId) {
  return getPauseReason() === 'meeting' ? MEETING_REFUSAL : revive(playerId);
}
