// Shared "send" helpers: what the server tells the pages, used by the event handlers
// (src/sockets.js) and the clock ticker (src/ticker.js). No game rules here.

import { exportPlayers, getHostLobby, getPlayer, getPublicPlayerList, getReadyPlayers } from './players.js';
import {
  cooldownLeftMs,
  countAliveCrewmates,
  exportGame,
  getAliveImposterIds,
  getGameState,
  getImposterIds,
  maxImposters,
  getMissionsOf,
  getResult,
  missionProgress,
} from './game.js';
import { clockView } from './clock.js';
import { exportMeeting } from './meeting.js';
import { writeSave } from './save.js';
import { getHostGameView } from './hostGame.js';
import { findMission, getMissionCatalog } from './missionCatalog.js';
import { getLocation } from './missionCodes.js';
import { settingsView } from './settings.js';
import { getBadges } from './badges.js';
import { listBans } from './bans.js';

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

// The public player list (names only). `target` is one socket, or `io` to send to everyone.
export function sendPlayerList(target) {
  target.emit('player_list', getPublicPlayerList());
}

// H1: { alive, total } crewmates. `target` is one socket, or `io` to send to everyone.
export function sendCrewCount(target) {
  target.emit('crew_count', countAliveCrewmates());
}

// J1: { leftMs, running }: the pages count down from it. `target` is one socket, or `io`.
export function sendGameClock(target) {
  target.emit('game_clock', clockView());
}

// J2/K7: after a pause (meeting or host), each imposter's frozen kill countdown starts again.
export function sendKillCooldowns(io) {
  for (const imposterId of getAliveImposterIds()) {
    const cooldown = cooldownLeftMs(imposterId);
    if (cooldown > 0) io.to(playerRoom(imposterId)).emit('kill_cooldown', { cooldownLeftMs: cooldown });
  }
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

// I8: the host's mission list: [{ id, major, title, location }]. `target` is one host socket, or the hosts room.
export function sendHostMissions(target) {
  target.emit('host_missions', getMissionCatalog().map((m) => ({ ...m, location: getLocation(m.id) })));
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

// K2: the game settings form { fields: [{ key, label, min, max, value }], editable } (editable = lobby only).
export function sendHostSettings(target) {
  target.emit('host_settings', { fields: settingsView(), editable: getGameState() === 'lobby' });
}

// K3: how many badges exist { count, editable } (editable = lobby only).
export function sendHostBadges(target) {
  target.emit('host_badges', { count: getBadges().length, editable: getGameState() === 'lobby' });
}

// K9: the banned players [{ id, name, at }] (never their keys).
export function sendHostBans(target) {
  target.emit('host_bans', listBans());
}

// What the host page shows: the lobby tabs, and during a game the
// connected / dead / disconnected tabs (host_game is null in the lobby). Also the settings, whose
// "editable" flag changes with the game state.
// `target` is one host socket (right after it logs in), or `io` for every logged-in host page.
export function sendHostView(target) {
  // K6: maxImposters = the most the host may ask for with the players who are ready now.
  target.emit('host_lobby', { ...getHostLobby(), maxImposters: maxImposters(getReadyPlayers().length) });
  target.emit('host_game', getHostGameView());
  sendHostSettings(target);
  sendHostBadges(target);
  sendHostBans(target);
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

// H3: the result plus who the imposters were (revealed to everyone at the end).
export function gameOverInfo() {
  return { ...getResult(), imposterNames: getImposterIds().map((id) => getPlayer(id)?.name).filter(Boolean) };
}
