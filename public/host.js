// Host page: for now, the Start button only tells the server it was pressed.

const socket = io();
const statusEl = document.getElementById('host-status');

document.getElementById('start-btn').addEventListener('click', () => {
  socket.emit('start_game');
  statusEl.textContent = 'Start sent';
});
