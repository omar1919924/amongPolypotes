import { addPlayer, cleanPlayerId, getPlayers, getPublicPlayerList, isPlayer } from './players.js';
import { isValidHostCode } from './host.js';
import { canJoin, canRename, getRoleOf, startGame } from './game.js';
import { makeQrSvg } from './qr.js';

// Private "room" per player: every connection with this playerId joins it,
// so a message sent there reaches that player only (even after a refresh).
const playerRoom = (playerId) => `player:${playerId}`;

export function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    // The client sends its stored playerId in the connection handshake.
    socket.data.playerId = cleanPlayerId(socket.handshake.auth?.playerId);
    console.log('client connected', socket.id, 'playerId:', socket.data.playerId);
    if (socket.data.playerId) socket.join(playerRoom(socket.data.playerId));

    // A newly opened page sees the current lobby right away.
    sendPlayerList(socket);

    socket.on('ping', () => handlePing(socket));
    socket.on('join', (name, reply) => handleJoin(io, socket, name, reply));
    socket.on('start_game', (data, reply) => handleStartGame(io, socket, data, reply));
  });
}

// `target` is one socket, or `io` to send to everyone.
function sendPlayerList(target) {
  target.emit('player_list', getPublicPlayerList());
}

// Each player gets only their own role, never anyone else's.
function sendRoles(io) {
  for (const player of getPlayers()) {
    io.to(playerRoom(player.playerId)).emit('role', { role: getRoleOf(player.playerId) });
  }
}

function handlePing(socket) {
  console.log('got ping from', socket.id);
  socket.emit('pong');
}

// `reply` is the Socket.IO acknowledgement callback: the page learns if the join worked.
async function handleJoin(io, socket, name, reply) {
  const respond = typeof reply === 'function' ? reply : () => {};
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

  console.log(
    `player joined: ${player.name} [${player.playerId}] badge #${player.badgeNumber} (${getPlayers().length} total)`,
  );
  sendPlayerList(io);

  // The token (and its QR) goes only to its owner, never in the public list.
  let qrSvg = null;
  try {
    qrSvg = await makeQrSvg(player.token);
  } catch (err) {
    console.log('QR generation failed:', err.message);
  }
  respond({ ok: true, name: player.name, badgeNumber: player.badgeNumber, token: player.token, qrSvg });
}

// `reply` is the Socket.IO acknowledgement callback: the host page gets the result back.
function handleStartGame(io, socket, data, reply) {
  const respond = typeof reply === 'function' ? reply : () => {};

  if (!isValidHostCode(data?.code)) {
    console.log('Start rejected: wrong host code from', socket.id);
    return respond({ ok: false, error: 'Wrong host code' });
  }

  const result = startGame(getPlayers());
  if (!result.ok) {
    console.log('Start rejected:', result.error);
    return respond({ ok: false, error: result.error });
  }

  console.log(`Game started. Imposter: ${result.imposter.name} [${result.imposter.playerId}]`);
  sendRoles(io);
  // Don't send the imposter's name back: the host may be playing too.
  respond({ ok: true, playerCount: getPlayers().length });
}
