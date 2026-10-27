// Host page: sends Start with the host code and shows the server's answer.

const CODE_KEY = 'hostCode';

const socket = io();
const form = document.getElementById('start-form');
const codeInput = document.getElementById('host-code');
const statusEl = document.getElementById('host-status');

// Remember the code on this device so the host doesn't retype it after a refresh.
try {
  codeInput.value = localStorage.getItem(CODE_KEY) ?? '';
} catch {}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = codeInput.value.trim();
  if (!code) return;
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch {}

  statusEl.textContent = 'Starting…';
  socket.emit('start_game', { code }, (res) => {
    statusEl.textContent = res.ok
      ? `Game started with ${res.playerCount} players`
      : `Refused: ${res.error}`;
  });
});
