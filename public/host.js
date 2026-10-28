// Host page: log in with the host code, watch who is waiting / ready, and start the game.

import { initTabs, renderHostLobby } from './hostLobby.js';

const CODE_KEY = 'hostCode';

const socket = io();
const loginForm = document.getElementById('login-form');
const codeInput = document.getElementById('host-code');
const statusEl = document.getElementById('host-status');
const panelEl = document.getElementById('host-panel');
const startBtn = document.getElementById('start-btn');

let hostCode = null;

// Remember the code on this device so the host doesn't retype it after a refresh.
try {
  codeInput.value = localStorage.getItem(CODE_KEY) ?? '';
} catch {}

initTabs();
socket.on('host_lobby', renderHostLobby);

function login(code) {
  socket.emit('host_login', { code }, (res) => {
    if (!res.ok) {
      statusEl.textContent = res.error;
      panelEl.hidden = true;
      loginForm.hidden = false;
      return;
    }
    hostCode = code;
    try {
      localStorage.setItem(CODE_KEY, code);
    } catch {}
    statusEl.textContent = '';
    loginForm.hidden = true;
    panelEl.hidden = false;
  });
}

loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = codeInput.value.trim();
  if (code) login(code);
});

// Log in again automatically after a reconnect (the server forgets who was a host).
socket.on('connect', () => {
  const code = hostCode ?? codeInput.value.trim();
  if (code) login(code);
});

startBtn.addEventListener('click', () => {
  statusEl.textContent = 'Starting…';
  socket.emit('start_game', { code: hostCode }, (res) => {
    if (!res.ok) {
      statusEl.textContent = `Refused: ${res.error}`;
      return;
    }
    const out = res.sittingOut ? `, ${res.sittingOut} sitting out (no badge scanned)` : '';
    statusEl.textContent = `Game started with ${res.playerCount} players${out}`;
  });
});
