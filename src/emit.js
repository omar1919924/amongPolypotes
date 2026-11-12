// Shared "send" helpers: what the server tells the pages, used by the event handlers
// (src/sockets.js) and the clock ticker (src/ticker.js). No game rules here.

import { exportPlayers, getHostLobby, getPlayer } from './players.js';
import {
  countAliveCrewmates,
  exportGame,
  getGameState,
  getImposterId,
  getMissionsOf,
  getResult,
  missionProgress,
} from './game.js';
import { clockView } from './clock.js';
import { exportMeeting } from './meeting.js';
import { writeSave } from './save.js';
import { getHostGameView } from './hostGame.js';
import { findMission } from './missionCatalog.js';
import { getLocation } from './missionCodes.js';

// Private "room" per player: every connection with this playerId joins it,
// so a message sent there reaches that player only (even after a refresh).
export const playerRoom = (playerId) => `player:${playerId}`;
// Host pages that entered the right host code.
export const HOSTS_ROOM = 'hosts';

// Socket.IO acknowledgement callback, or a no-op if the client didn't pass one.
export const replier = (reply) => (typeof reply === 'function' ? reply : () => {});

// G2: called after every change, so a server restart picks up where the game was.
// A failed write is logged but doesn't stop the game.
export function saveGame() {
  try {
    writeSave({ players: exportPlayers(), game: exportGame(), meeting: exportMeeting() });
  } catch (err) {
    console.error('Could not save the game:', err.message);
  }
}

// H1: { alive, total } crewmates. `target` is one socket, or `io` to send to everyone.
export function sendCrewCount(target) {
  target.emit('crew_count', countAliveCrewmates());
}

// J1: { leftMs, running }: the pages count down from it. `target` is one socket, or `io`.
export function sendGameClock(target) {
  target.emit('game_clock', clockView());
}

// I4: the player's own missions, with what the phone needs to show them:
// [{ id, title, major, location, done }]. `target` is a socket or a player room.
export function sendMyMissions(target, playerId) {
  target.emit('my_missions', getMissionsOf(playerId).map((m) => missionInfo(m.id, m.done)));
}

export function missionInfo(id, done = false) {
  const mission = findMission(id);
  return { id, title: mission?.title ?? id, major: mission?.major ?? '', location: getLocation(id), done };
}

// I6: team progress { done, total }. `target` is one socket, or `io` to send to everyone.
export function sendMissionProgress(target) {
  target.emit('mission_progress', missionProgress());
}

// A player died (F3 kill or J3 vote): tell them (`data` goes with you_died, e.g. { ejected: true }),
// update the crew count, and tell everyone who got one of their missions (I7).
// added = [{ playerId, missionId }] from tryKill / eject.
export function announceDeath(io, victimId, added, data = {}) {
  io.to(playerRoom(victimId)).emit('you_died', data);
  const crew = countAliveCrewmates();
  console.log(`${crew.alive}/${crew.total} crewmates still alive`);
  sendCrewCount(io);
  for (const { playerId, missionId } of added) {
    console.log(`mission ${missionId} moved to [${playerId}]`);
    io.to(playerRoom(playerId)).emit('mission_added', missionInfo(missionId));
  }
  for (const playerId of new Set(added.map((a) => a.playerId))) {
    sendMyMissions(io.to(playerRoom(playerId)), playerId);
  }
  sendMissionProgress(io);
}

// What the host page shows: the lobby tabs, and during a game the
// connected / dead / disconnected tabs (host_game is null in the lobby).
// `target` is one host socket (right after it logs in), or `io` for every logged-in host page.
export function sendHostView(target) {
  target.emit('host_lobby', getHostLobby());
  target.emit('host_game', getHostGameView());
}

export function broadcastHostView(io) {
  sendHostView(io.to(HOSTS_ROOM));
}

// H2: tell every page the game is over.
export function endGame(io, result) {
  console.log(`GAME OVER: ${result.winner === 'imposter' ? 'the imposter wins' : 'the crewmates win'} (${result.reason})`);
  io.emit('game_state', { state: getGameState() });
  io.emit('game_over', gameOverInfo());
}

// H3: the result plus who the imposter was (revealed to everyone at the end).
export function gameOverInfo() {
  return { ...getResult(), imposterName: getPlayer(getImposterId())?.name ?? null };
}
