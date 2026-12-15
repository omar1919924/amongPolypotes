// K7/K8/K9: socket side of the host's game controls (rules in src/hostControl.js). Host code required.
// The host page names players by badge number (it never gets playerIds).

import { checkHostCode } from './host.js';
import {
  addMinutes,
  banPlayer,
  hostKillPlayer,
  hostPause,
  hostResume,
  hostRevivePlayer,
  unbanPlayer,
} from './hostControl.js';
import { checkGameOver, isParticipant } from './game.js';
import { findPlayerIdByHandle, getPlayers } from './players.js';
import {
  announceDeath,
  broadcastHostView,
  endGame,
  playerRoom,
  replier,
  saveGame,
  sendCrewCount,
  sendGameClock,
  sendKillCooldowns,
  sendPlayerList,
} from './emit.js';
import { sendMeetingButtons } from './meetingSockets.js';

export function registerHostControlHandlers(io, socket) {
  socket.on('host_add_time', (data, reply) => handleAddTime(io, socket, data, reply));
  socket.on('host_pause', (data, reply) => handlePause(io, socket, data, reply));
  socket.on('host_resume', (data, reply) => handleResume(io, socket, data, reply));
  socket.on('host_kill', (data, reply) => handleKill(io, socket, data, reply));
  socket.on('host_revive', (data, reply) => handleRevive(io, socket, data, reply));
  socket.on('host_ban', (data, reply) => handleBan(io, socket, data, reply));
  socket.on('host_unban', (data, reply) => handleUnban(io, socket, data, reply));
}

// The player in the current game wearing this badge, or undefined.
const inGameByBadge = (badgeNumber) =>
  getPlayers().find((p) => p.badgeNumber === Number(badgeNumber) && isParticipant(p.playerId));

// data = { code, minutes }: every clock (phones, host pages) jumps forward.
function handleAddTime(io, socket, data, reply) {
  const minutes = Number(data?.minutes);
  if (!apply(socket, data, reply, 'add time', () => addMinutes(minutes))) return;
  console.log(`HOST: +${minutes} min on the clock`);
  sendGameClock(io);
  broadcastHostView(io);
}

// data = { code }: every phone shows the pause screen; kills and missions are refused.
function handlePause(io, socket, data, reply) {
  if (!apply(socket, data, reply, 'pause', () => hostPause())) return;
  console.log('HOST: game paused');
  io.emit('game_paused', { paused: true });
  sendGameClock(io); // stopped
  broadcastHostView(io);
}

// data = { code }: the game goes on where it was.
function handleResume(io, socket, data, reply) {
  if (!apply(socket, data, reply, 'resume', () => hostResume())) return;
  console.log('HOST: game resumed');
  io.emit('game_paused', { paused: false });
  sendGameClock(io); // running again
  sendMeetingButtons(io); // the buttons' countdowns went on locally during the pause
  sendKillCooldowns(io); // frozen during the pause
  broadcastHostView(io);
}

// K8 data = { code, badgeNumber }: that player gets the death screen, their missions move, the crew count
// drops; it can end the game (last crewmates, or the last imposter).
function handleKill(io, socket, data, reply) {
  const player = inGameByBadge(data?.badgeNumber);
  let added = [];
  const ok = apply(socket, data, reply, 'kill', () => {
    const result = hostKillPlayer(player?.playerId); // no player: refused ("No game" first, else "not in the game")
    added = result.added ?? [];
    return result;
  });
  if (!ok) return;
  console.log(`HOST KILL: ${player.name} [${player.playerId}]`);
  announceDeath(io, player.playerId, added);
  finishHostChange(io);
}

// K8 data = { code, badgeNumber }: a dead player comes back. Their phone reloads and rebuilds itself alive.
function handleRevive(io, socket, data, reply) {
  const player = inGameByBadge(data?.badgeNumber);
  const ok = apply(socket, data, reply, 'revive', () => hostRevivePlayer(player?.playerId));
  if (!ok) return;
  console.log(`HOST REVIVE: ${player.name} [${player.playerId}]`);
  io.to(playerRoom(player.playerId)).emit('revived');
  sendCrewCount(io);
  finishHostChange(io);
}

// K9 data = { code, handle } (lobby rows carry a handle, never the playerId): the player is removed and their
// phone shows "You can't join this game".
function handleBan(io, socket, data, reply) {
  let player = null;
  const ok = apply(socket, data, reply, 'ban', () => {
    const result = banPlayer(findPlayerIdByHandle(data?.handle));
    player = result.player ?? null;
    return result;
  });
  if (!ok) return;
  console.log(`HOST BAN: ${player.name} [${player.playerId}]`);
  io.to(playerRoom(player.playerId)).emit('banned');
  sendPlayerList(io);
  broadcastHostView(io); // also the bans list
}

// K9 data = { code, id }: that browser may join again.
function handleUnban(io, socket, data, reply) {
  let name = '';
  const ok = apply(socket, data, reply, 'unban', () => {
    const result = unbanPlayer(data?.id);
    name = result.name ?? '';
    return result;
  });
  if (!ok) return;
  console.log(`HOST UNBAN: ${name}`);
  broadcastHostView(io);
}

// After a kill / revive: the game may be over (saved again if so); the hosts see the new lists.
function finishHostChange(io) {
  const over = checkGameOver();
  if (over) {
    saveGame();
    endGame(io, over);
  }
  broadcastHostView(io);
}

// Checks the host code and runs the rule. Answers the host page; on success also saves.
// Returns true when the change was made.
function apply(socket, data, reply, what, rule) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log(`host ${what} rejected:`, auth.error);
    respond(auth);
    return false;
  }
  const result = rule();
  if (!result.ok) {
    console.log(`host ${what} refused (${result.error})`);
    respond(result);
    return false;
  }
  saveGame();
  respond({ ok: true });
  return true;
}
