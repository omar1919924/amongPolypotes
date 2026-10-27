// `io` comes from /socket.io/socket.io.js, which Socket.IO serves automatically.
const socket = io();
const status = document.getElementById('status');

socket.on('connect', () => {
  socket.emit('ping');
});

socket.on('pong', () => {
  status.textContent = 'pong';
});
