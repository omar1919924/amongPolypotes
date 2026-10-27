import { addPlayer, cleanPlayerId, getPlayers, getPublicPlayerList } from './players.js';

export function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    // The client sends its stored playerId in the connection handshake.
    socket.data.playerId = cleanPlayerId(socket.handshake.auth?.playerId);
    console.log('client connected', socket.id, 'playerId:', socket.data.playerId);

    // A newly opened page sees the current lobby right away.
    sendPlayerList(socket);

    socket.on('ping', () => handlePing(socket));
    socket.on('join', (name) => handleJoin(io, socket, name));
    socket.on('start_game', () => handleStartGame(socket));
  });
}

// `target` is one socket, or `io` to send to everyone.
function sendPlayerList(target) {
  target.emit('player_list', getPublicPlayerList());
}

function handlePing(socket) {
  console.log('got ping from', socket.id);
  socket.emit('pong');
}

function handleJoin(io, socket, name) {
  const player = addPlayer(socket.data.playerId, socket.id, name);
  if (!player) return;
  console.log(`player joined: ${player.name} [${player.playerId}] (${getPlayers().length} total)`);
  sendPlayerList(io);
}

// B4: no game logic yet, just prove the button reaches the server.
function handleStartGame(socket) {
  console.log('host pressed Start', socket.id);
}
