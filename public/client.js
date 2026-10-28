import { getPlayerId } from './identity.js';
import { renderPlayerList } from './playerList.js';
import { showRole } from './role.js';
import { showBadge } from './badge.js';

const playerId = getPlayerId();

// `io` comes from /socket.io/socket.io.js, which Socket.IO serves automatically.
// `auth` is sent to the server with every (re)connection.
const socket = io({ auth: { playerId } });

const statusEl = document.getElementById('status');
document.getElementById('player-id').textContent = playerId;

socket.on('connect', () => {
  socket.emit('ping');
});

socket.on('pong', () => {
  statusEl.textContent = 'pong';
});

socket.on('player_list', renderPlayerList);
socket.on('role', showRole);

const joinForm = document.getElementById('join-form');
const nameInput = document.getElementById('name');

joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = nameInput.value.trim();
  if (!name) return;
  statusEl.textContent = 'Joining…';
  // The server answers whether we got in (e.g. refused if a game is in progress).
  socket.emit('join', name, (res) => {
    if (res.ok) {
      joinForm.hidden = true;
      statusEl.textContent = `Joined as ${res.name}`;
      showBadge(res);
    } else {
      statusEl.textContent = res.error;
    }
  });
});
