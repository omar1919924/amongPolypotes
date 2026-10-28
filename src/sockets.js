import {
  addPlayer,
  claimBadge,
  cleanPlayerId,
  findPlayerByToken,
  getHostLobby,
  getPlayer,
  getPlayers,
  getPublicPlayerList,
  getReadyPlayers,
  isPlayer,
} from './players.js';
import { isValidHostCode } from './host.js';
import {
  canClaimBadge,
  canJoin,
  canRename,
  cooldownLeftMs,
  getGameState,
  getRoleOf,
  isDead,
  KILL_COOLDOWN_MS,
  startGame,
  tryKill,
} from './game.js';

// Private "room" per player: every connection with this playerId joins it,
// so a message sent there reaches that player only (even after a refresh).
const playerRoom = (playerId) => `player:${playerId}`;
// Host pages that entered the right host code.
const HOSTS_ROOM = 'hosts';

export function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    // The client sends its stored playerId in the connection handshake.
    socket.data.playerId = cleanPlayerId(socket.handshake.auth?.playerId);
    console.log('client connected', socket.id, 'playerId:', socket.data.playerId);
    if (socket.data.playerId) socket.join(playerRoom(socket.data.playerId));

    // A newly opened page sees the current lobby right away.
    sendPlayerList(socket);

    // G1: a known player (page reload, reconnect) gets their name, badge and role back,
    // without having to join again.
    const state = playerStateFor(socket.data.playerId);
    if (state) socket.emit('welcome_back', state);

    // F4: a dead player stays dead, even after reloading the page.
    if (socket.data.playerId && isDead(socket.data.playerId)) {
      socket.emit('you_died', { again: true });
    }

    socket.on('ping', () => handlePing(socket));
    socket.on('join', (name, reply) => handleJoin(io, socket, name, reply));
    socket.on('claim_badge', (token, reply) => handleClaimBadge(io, socket, token, reply));
    socket.on('game_scan', (text, reply) => handleGameScan(io, socket, text, reply));
    socket.on('host_login', (data, reply) => handleHostLogin(socket, data, reply));
    socket.on('start_game', (data, reply) => handleStartGame(io, socket, data, reply));
  });
}

// Socket.IO acknowledgement callback, or a no-op if the client didn't pass one.
const replier = (reply) => (typeof reply === 'function' ? reply : () => {});

// What a player's own page needs: { name, badgeNumber, role }, or null if unknown.
// role: null in the lobby; during a game 'imposter' / 'crewmate', or 'spectator' if not in it.
function playerStateFor(playerId) {
  const player = playerId ? getPlayer(playerId) : null;
  if (!player) return null;
  const role = getGameState() === 'playing' ? (getRoleOf(playerId) ?? 'spectator') : null;
  // F6: after a reload, the imposter's countdown picks up where it was.
  const cooldown = role === 'imposter' ? cooldownLeftMs() : 0;
  return { ...player, role, ...(cooldown > 0 && { cooldownLeftMs: cooldown }) };
}

// `target` is one socket, or `io` to send to everyone.
function sendPlayerList(target) {
  target.emit('player_list', getPublicPlayerList());
}

// To every logged-in host page.
function broadcastHostLobby(io) {
  io.to(HOSTS_ROOM).emit('host_lobby', getHostLobby());
}

// To one host page (right after it logs in).
function sendHostLobby(socket) {
  socket.emit('host_lobby', getHostLobby());
}

// Each player gets only their own role. Players who didn't scan a badge sit this game out.
function sendRoles(io) {
  for (const player of getPlayers()) {
    const role = getRoleOf(player.playerId) ?? 'spectator';
    io.to(playerRoom(player.playerId)).emit('role', { role });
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

  const check = canJoin(isPlayer(playerId));
  if (!check.ok) {
    console.log(`join rejected (${check.error}) for [${playerId}]`);
    return respond(check);
  }

  const { player, error } = addPlayer(playerId, socket.id, name, { allowRename: canRename() });
  if (error) {
    console.log(`join rejected (${error}) for [${playerId}]`);
    return respond({ ok: false, error });
  }

  console.log(`player joined: ${player.name} [${player.playerId}] (${getPlayers().length} total)`);
  // badgeNumber is null until the player scans a badge; role is null in the lobby.
  respond({ ok: true, ...playerStateFor(playerId) });
  sendPlayerList(io);
  broadcastHostLobby(io);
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

  if (!already) console.log(`${player.name} claimed badge #${badge.number} -> ready`);
  respond({ ok: true, badgeNumber: badge.number });
  broadcastHostLobby(io);
}

// A player scanned a QR code during the game. The server decides what it means,
// so the page behaves the same for the imposter and crewmates.
function handleGameScan(io, socket, text, reply) {
  const respond = replier(reply);
  const scannerId = socket.data.playerId;
  const token = typeof text === 'string' ? text.trim().slice(0, 200) : '';
  console.log(`game scan from [${scannerId}]: ${token}`);

  const target = findPlayerByToken(token);
  const result = tryKill(scannerId, target);
  if (!result.ok) {
    console.log(`kill rejected (${result.error}) for [${scannerId}]`);
    return respond(result);
  }

  console.log(`KILL: [${scannerId}] killed ${target.name} (badge #${target.badgeNumber})`);
  io.to(playerRoom(target.playerId)).emit('you_died');
  respond({ ok: true, message: `You killed ${target.name}`, cooldownLeftMs: KILL_COOLDOWN_MS });
}

function handleHostLogin(socket, data, reply) {
  const respond = replier(reply);
  if (!isValidHostCode(data?.code)) {
    console.log('host login rejected: wrong code from', socket.id);
    return respond({ ok: false, error: 'Wrong host code' });
  }
  socket.join(HOSTS_ROOM);
  console.log('host logged in', socket.id);
  respond({ ok: true });
  sendHostLobby(socket);
}

function handleStartGame(io, socket, data, reply) {
  const respond = replier(reply);

  if (!isValidHostCode(data?.code)) {
    console.log('Start rejected: wrong host code from', socket.id);
    return respond({ ok: false, error: 'Wrong host code' });
  }

  // Only players who scanned their badge take part.
  const readyPlayers = getReadyPlayers();
  const result = startGame(readyPlayers);
  if (!result.ok) {
    console.log('Start rejected:', result.error);
    return respond({ ok: false, error: result.error });
  }

  const sittingOut = getPlayers().length - readyPlayers.length;
  console.log(
    `Game started with ${readyPlayers.length} players (${sittingOut} sitting out). ` +
      `Imposter: ${result.imposter.name} [${result.imposter.playerId}]`,
  );
  sendRoles(io);
  // Don't send the imposter's name back: the host may be playing too.
  respond({ ok: true, playerCount: readyPlayers.length, sittingOut });
}
