import {
  addPlayer,
  claimBadge,
  clearBadges,
  checkDevice,
  cleanPlayerId,
  clearPlayers,
  findPlayerByToken,
  findPlayerIdByHandle,
  getPlayer,
  getPlayers,
  getReadyPlayers,
  isPlayer,
} from './players.js';
import { checkHostCode } from './host.js';
import {
  canClaimBadge,
  canJoin,
  canRename,
  cooldownLeftMs,
  checkGameOver,
  countAliveCrewmates,
  finishMission,
  getImposterIds,
  missionProgress,
  startMission,
  getGameState,
  getPauseReason,
  getResult,
  resetGame,
  getRoleOf,
  isDead,
  startGame,
  tryKill,
  wasEjected,
} from './game.js';
import { markOffline, markOnline } from './presence.js';
import { approveRecovery, clearRecoveries, dropRequestsFrom, isRetired, requestRecovery } from './recovery.js';
import { resetMeeting } from './meeting.js';
import { registerMeetingHandlers, sendMeetingButtons, sendMeetingState } from './meetingSockets.js';
import { killCooldownMs } from './settings.js';
import { registerMissionAdminHandlers } from './missionAdminSockets.js';
import { registerSettingsHandlers } from './settingsSockets.js';
import { registerAdminHandlers } from './adminSockets.js';
import { registerHostControlHandlers } from './hostControlSockets.js';
import { findMission, getMissionCatalog } from './missionCatalog.js';
import { findMissionByToken } from './missionCodes.js';
import {
  announceDeath,
  broadcastHostView,
  endGame,
  gameOverInfo,
  HOSTS_ROOM,
  playerRoom,
  replier,
  saveGame,
  sendCrewCount,
  sendGameClock,
  sendHostMissions,
  sendHostView,
  sendMissionProgress,
  sendMyMissions,
  sendPlayerList,
} from './emit.js';
import { isBanned } from './bans.js';

export function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    // The client sends its stored playerId and its browser's deviceKey in the connection handshake.
    socket.data.playerId = cleanPlayerId(socket.handshake.auth?.playerId);
    socket.data.deviceKey = cleanPlayerId(socket.handshake.auth?.deviceKey);
    console.log('client connected', socket.id, 'playerId:', socket.data.playerId);
    // One player = one device. Refused: the old phone after an accepted recovery (retired ID),
    // or a second device using the same playerId. It becomes an unknown phone; the page drops the ID.
    if (socket.data.playerId) {
      const device = isRetired(socket.data.playerId)
        ? { ok: false }
        : checkDevice(socket.data.playerId, socket.data.deviceKey);
      if (device.locked) saveGame();
      if (!device.ok) {
        console.log(`[${socket.data.playerId}] refused: already used on another device (socket ${socket.id})`);
        socket.data.playerId = null;
        socket.emit('badge_moved');
      }
    }
    if (socket.data.playerId) {
      socket.join(playerRoom(socket.data.playerId));
      markOnline(socket.data.playerId);
      broadcastHostView(io); // G3: the host sees this player as connected
    }

    // K9: a banned browser is told so (its page shows why); joining and badge recovery are refused below.
    if (bannedSocket(socket)) socket.emit('banned');

    // A newly opened page sees the current lobby right away.
    sendPlayerList(socket);
    // G3: an unknown phone during a game is offered "scan your badge to get back in".
    socket.emit('game_state', { state: getGameState() });
    // H1: during a game, every page shows how many crewmates are still alive.
    if (getGameState() !== 'lobby') sendCrewCount(socket);
    // J1: and how much time is left.
    if (getGameState() === 'playing') sendGameClock(socket);
    // K7: the host paused the game. Sent before welcome_back, so the page doesn't show the scanner first.
    if (getGameState() === 'playing' && getPauseReason() === 'host') socket.emit('game_paused', { paused: true });

    // G1: a known player (page reload, reconnect) gets their name, badge and role back,
    // without having to join again.
    const state = playerStateFor(socket.data.playerId);
    if (state) socket.emit('welcome_back', state);

    // F4: a dead player stays dead, even after reloading the page (J3: and "voted out" stays "voted out").
    if (socket.data.playerId && isDead(socket.data.playerId)) {
      socket.emit('you_died', { again: true, ...(wasEjected(socket.data.playerId) && { ejected: true }) });
    }

    // H2/H3: a page opened after the end still gets the result screen. Sent after
    // welcome_back, so the page already knows its role (victory or defeat).
    if (getResult()) socket.emit('game_over', gameOverInfo());

    // J2: the player's emergency button, and the meeting if one is on. Sent after you_died,
    // so the page already knows whether it is dead.
    sendMeetingState(socket, socket.data.playerId);

    // I4/I6: during a game, the player's own mission list and the team progress.
    if (getGameState() !== 'lobby') {
      if (state?.role && state.role !== 'spectator') sendMyMissions(socket, socket.data.playerId);
      sendMissionProgress(socket);
    }

    socket.on('ping', () => handlePing(socket));
    socket.on('join', (name, reply) => handleJoin(io, socket, name, reply));
    socket.on('claim_badge', (token, reply) => handleClaimBadge(io, socket, token, reply));
    socket.on('game_scan', (text, reply) => handleGameScan(io, socket, text, reply));
    socket.on('mission_done', (data, reply) => handleMissionDone(io, socket, data, reply));
    socket.on('host_login', (data, reply) => handleHostLogin(socket, data, reply));
    socket.on('start_game', (data, reply) => handleStartGame(io, socket, data, reply));
    socket.on('end_game', (data, reply) => handleEndGame(io, socket, data, reply));
    socket.on('restart_game', (data, reply) => handleRestartGame(io, socket, data, reply));
    socket.on('recover_request', (token, reply) => handleRecoverRequest(io, socket, token, reply));
    socket.on('approve_recovery', (data, reply) => handleApproveRecovery(io, socket, data, reply));
    registerMeetingHandlers(io, socket);
    registerMissionAdminHandlers(io, socket);
    registerSettingsHandlers(io, socket);
    registerAdminHandlers(io, socket);
    registerHostControlHandlers(io, socket);
    socket.on('disconnect', () => handleDisconnect(io, socket));
  });
}

// What a player's own page needs: { name, badgeNumber, role }, or null if unknown.
// role: null in the lobby; during (or after) a game 'imposter' / 'crewmate', or 'spectator' if not in it.
function playerStateFor(playerId) {
  const player = playerId ? getPlayer(playerId) : null;
  if (!player) return null;
  const role = getGameState() !== 'lobby' ? (getRoleOf(playerId) ?? 'spectator') : null;
  // F6: after a reload, the imposter's countdown picks up where it was.
  const cooldown = role === 'imposter' && getGameState() === 'playing' ? cooldownLeftMs(playerId) : 0;
  const partners = role === 'imposter' ? partnersOf(playerId) : [];
  return {
    ...player,
    role,
    ...(cooldown > 0 && { cooldownLeftMs: cooldown }),
    ...(partners.length && { partners }),
  };
}

// K6: the names of the other imposters (an imposter knows their team; never sent to anyone else).
function partnersOf(playerId) {
  return getImposterIds()
    .filter((id) => id !== playerId)
    .map((id) => getPlayer(id)?.name)
    .filter(Boolean);
}

// Each player gets only their own role. Players who didn't scan a badge sit this game out.
function sendRoles(io) {
  for (const player of getPlayers()) {
    const role = getRoleOf(player.playerId) ?? 'spectator';
    const partners = role === 'imposter' ? partnersOf(player.playerId) : [];
    io.to(playerRoom(player.playerId)).emit('role', { role, ...(partners.length && { partners }) });
  }
}

function handlePing(socket) {
  console.log('got ping from', socket.id);
  socket.emit('pong');
}

function handleJoin(io, socket, name, reply) {
  const respond = replier(reply);
  const { playerId } = socket.data;

  if (!playerId) return respond({ ok: false, error: 'Missing player ID. Reload the page.' });
  if (bannedSocket(socket)) return respond({ ok: false, error: BANNED_ERROR });

  const check = canJoin(isPlayer(playerId));
  if (!check.ok) {
    console.log(`join rejected (${check.error}) for [${playerId}]`);
    return respond(check);
  }

  const { player, error } = addPlayer(playerId, socket.id, name, {
    allowRename: canRename(),
    deviceKey: socket.data.deviceKey, // a new player is locked to this browser
  });
  if (error) {
    console.log(`join rejected (${error}) for [${playerId}]`);
    return respond({ ok: false, error });
  }

  console.log(`player joined: ${player.name} [${player.playerId}] (${getPlayers().length} total)`);
  saveGame();
  // badgeNumber is null until the player scans a badge; role is null in the lobby.
  respond({ ok: true, ...playerStateFor(playerId) });
  sendPlayerList(io);
  broadcastHostView(io);
}

// The player scanned a QR code to claim their badge.
function handleClaimBadge(io, socket, token, reply) {
  const respond = replier(reply);

  const check = canClaimBadge();
  if (!check.ok) return respond(check);

  const { player, badge, already, error } = claimBadge(socket.data.playerId, token);
  if (error) {
    console.log(`badge scan rejected (${error}) for [${socket.data.playerId}]`);
    return respond({ ok: false, error });
  }

  if (!already) {
    console.log(`${player.name} claimed badge #${badge.number} -> ready`);
    saveGame();
  }
  respond({ ok: true, badgeNumber: badge.number });
  broadcastHostView(io);
}

// A player scanned a QR code during the game. The server decides what it means,
// so the page behaves the same for the imposter and crewmates.
function handleGameScan(io, socket, text, reply) {
  const respond = replier(reply);
  const scannerId = socket.data.playerId;
  const token = typeof text === 'string' ? text.trim().slice(0, 200) : '';
  console.log(`game scan from [${scannerId}]: ${token}`);

  // I5: a mission QR code. Same path for the imposter (fake list), so nobody can tell.
  const missionId = findMissionByToken(token);
  if (missionId) {
    const started = startMission(scannerId, missionId);
    if (!started.ok) {
      console.log(`mission scan rejected (${started.error}) for [${scannerId}]`);
      return respond(started);
    }
    console.log(`[${scannerId}] started mission ${missionId}`);
    saveGame();
    return respond({ ok: true, message: `Mission: ${findMission(missionId)?.title ?? missionId}`, mission: missionId });
  }

  const target = findPlayerByToken(token);
  const result = tryKill(scannerId, target);
  if (!result.ok) {
    console.log(`kill rejected (${result.error}) for [${scannerId}]`);
    return respond(result);
  }

  console.log(`KILL: [${scannerId}] killed ${target.name} (badge #${target.badgeNumber})`);
  const over = checkGameOver(); // H2: this kill may end the game
  saveGame();
  // I7: the victim's unfinished missions moved to other players: each one is told.
  announceDeath(io, target.playerId, result.added);
  if (over) endGame(io, over);
  broadcastHostView(io); // G3: the victim moves to the host's Dead tab
  // No cooldown to show once the game is over.
  respond({ ok: true, message: `You killed ${target.name}`, ...(!over && { cooldownLeftMs: killCooldownMs() }) });
}

// I6: the player finished the mission they scanned.
function handleMissionDone(io, socket, data, reply) {
  const respond = replier(reply);
  const playerId = socket.data.playerId;
  const missionId = typeof data?.missionId === 'string' ? data.missionId : '';
  const done = finishMission(playerId, missionId);
  if (!done.ok) {
    console.log(`mission done rejected (${done.error}) for [${playerId}]`);
    return respond(done);
  }
  const progress = missionProgress();
  console.log(`[${playerId}] finished mission ${missionId}${done.counted ? '' : ' (fake)'}: ${progress.done}/${progress.total}`);
  const over = checkGameOver(); // I6: the last mission ends the game
  saveGame();
  respond({ ok: true });
  sendMyMissions(io.to(playerRoom(playerId)), playerId);
  sendMissionProgress(io);
  if (over) endGame(io, over);
  broadcastHostView(io);
}

function handleHostLogin(socket, data, reply) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log('host login rejected:', auth.error, 'from', socket.id);
    return respond(auth);
  }
  socket.join(HOSTS_ROOM);
  console.log('host logged in', socket.id);
  respond({ ok: true });
  sendHostView(socket);
  sendHostMissions(socket); // I8
}

function handleStartGame(io, socket, data, reply) {
  const respond = replier(reply);

  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log('Start rejected:', auth.error, 'from', socket.id);
    return respond(auth);
  }

  // Only players who scanned their badge take part. K6: data.imposters = how many imposters (default 1),
  // data.chosen = handles of the ready players the host picked as imposters (the rest are drawn).
  const readyPlayers = getReadyPlayers();
  const chosen = (Array.isArray(data?.chosen) ? data.chosen : []).map(findPlayerIdByHandle);
  if (chosen.some((id) => !id)) {
    return respond({ ok: false, error: 'A player you picked as imposter is not in the lobby any more' });
  }
  const result = startGame(readyPlayers, getMissionCatalog().map((m) => m.id), {
    imposters: data?.imposters ?? 1,
    chosen,
  });
  if (!result.ok) {
    console.log('Start rejected:', result.error);
    return respond({ ok: false, error: result.error });
  }

  const sittingOut = getPlayers().length - readyPlayers.length;
  console.log(
    `Game started with ${readyPlayers.length} players (${sittingOut} sitting out). ` +
      `Imposters: ${result.imposters.map((p) => `${p.name} [${p.playerId}]`).join(', ')}`,
  );
  clearRecoveries();
  resetMeeting();
  saveGame();
  sendRoles(io);
  io.emit('game_state', { state: getGameState() });
  console.log(`${countAliveCrewmates().total} crewmates at the start`);
  sendCrewCount(io);
  sendGameClock(io); // J1: the countdown starts on every phone
  sendMeetingButtons(io); // J2: everyone's emergency button, locked at first
  for (const player of readyPlayers) sendMyMissions(io.to(playerRoom(player.playerId)), player.playerId);
  sendMissionProgress(io);
  broadcastHostView(io); // the host page switches to the in-game tabs
  // Don't send the imposter's name back: the host may be playing too.
  respond({ ok: true, playerCount: readyPlayers.length, sittingOut });
}

// H4: the host pressed "End game" and typed the host code again to confirm.
// Works during a game or after game over. Everyone goes back to an empty lobby and joins again.
function handleEndGame(io, socket, data, reply) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log('End game rejected:', auth.error, 'from', socket.id);
    return respond(auth);
  }
  if (getGameState() === 'lobby') return respond({ ok: false, error: 'No game to end' });

  resetGame();
  resetMeeting();
  clearPlayers();
  clearRecoveries();
  saveGame();
  console.log('GAME ENDED by the host: back to an empty lobby');

  io.emit('game_reset'); // phones reload and show the join form
  sendPlayerList(io);
  broadcastHostView(io); // the host page goes back to the lobby tabs
  respond({ ok: true });
}

// H5: new game with the same players. The game is wiped (roles, deaths, missions, result), players
// keep their names but lose their badge, so everyone scans a badge again before the next Start.
function handleRestartGame(io, socket, data, reply) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log('Restart rejected:', auth.error, 'from', socket.id);
    return respond(auth);
  }
  if (getGameState() === 'lobby') return respond({ ok: false, error: 'No game to restart' });

  resetGame();
  resetMeeting();
  clearBadges();
  clearRecoveries();
  saveGame();
  console.log(`NEW GAME (same ${getPlayers().length} players): back to the lobby, badges to scan again`);

  io.emit('game_restart'); // phones reload into the lobby and show the badge scanner
  io.emit('game_state', { state: getGameState() });
  sendPlayerList(io);
  broadcastHostView(io); // the host page goes back to the lobby tabs (everyone "waiting for scan")
  respond({ ok: true, playerCount: getPlayers().length });
}

// G3: a phone that lost its identity scanned a badge to get back into the game.
// It only gets the identity once the host accepts (handleApproveRecovery).
function handleRecoverRequest(io, socket, token, reply) {
  const respond = replier(reply);
  if (bannedSocket(socket)) return respond({ ok: false, error: BANNED_ERROR });
  const result = requestRecovery(token, socket.id);
  if (!result.ok) {
    console.log(`recovery refused (${result.error}) for socket ${socket.id}`);
    return respond(result);
  }
  console.log(`recovery requested for ${result.player.name} (badge #${result.player.badgeNumber}) by socket ${socket.id}`);
  respond({ ok: true, message: `Badge #${result.player.badgeNumber}: waiting for the host to accept…` });
  broadcastHostView(io); // the Accept button appears on the host page
}

// G3: the host pressed Accept next to a disconnected player.
function handleApproveRecovery(io, socket, data, reply) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) return respond(auth);

  const result = approveRecovery(data?.badgeNumber);
  broadcastHostView(io);
  if (!result.ok) {
    console.log(`recovery approval refused (${result.error})`);
    return respond(result);
  }
  console.log(`recovery accepted: ${result.player.name} (badge #${result.player.badgeNumber})`);
  // Only the phone that asked gets the new playerId; it saves it and reloads (then G1 does the rest).
  // The old ID is retired, so the old phone can't come back with it: one badge, one phone.
  // (No old page to kick here: Accept is refused while the old phone is connected.)
  io.to(result.socketId).emit('recovered', { playerId: result.newId });
  saveGame();
  respond({ ok: true, message: `${result.player.name} is back in the game` });
}

// K9: checked live, so an unban works without reloading the page.
const BANNED_ERROR = "You can't join this game. Ask the host.";
function bannedSocket(socket) {
  return isBanned({ deviceKey: socket.data.deviceKey, playerId: socket.data.playerId });
}

function handleDisconnect(io, socket) {
  if (socket.data.playerId) markOffline(socket.data.playerId);
  dropRequestsFrom(socket.id);
  broadcastHostView(io); // the host sees this player as disconnected
}
