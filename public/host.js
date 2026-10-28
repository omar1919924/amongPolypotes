// Host page: log in with the host code, watch who is waiting / ready, and start the game.
// During the game: who is connected / dead / disconnected, and accept badge-scan recoveries (G3).

import { initTabs } from './hostTabs.js';
import { renderHostLobby } from './hostLobby.js';
import { renderHostGame } from './hostGame.js';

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

const lobbyView = document.getElementById('lobby-view');
const gameView = document.getElementById('game-view');

initTabs(lobbyView);
initTabs(gameView);
socket.on('host_lobby', renderHostLobby);

// null in the lobby; during a game { connected, dead, disconnected }.
socket.on('host_game', (game) => {
  lobbyView.hidden = Boolean(game);
  gameView.hidden = !game;
  if (game) renderHostGame(game, acceptRecovery);
  else showEndForm(false); // back in the lobby (e.g. another host page ended the game)
});

function acceptRecovery(badgeNumber) {
  statusEl.textContent = `Accepting badge #${badgeNumber}…`;
  socket.emit('approve_recovery', { code: hostCode, badgeNumber }, (res) => {
    statusEl.textContent = res.ok ? res.message : `Refused: ${res.error}`;
  });
}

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

// --- H4: End game (asks for the host code again to confirm) ---------------------

const endBtn = document.getElementById('end-btn');
const endForm = document.getElementById('end-form');
const endCodeInput = document.getElementById('end-code');

function showEndForm(visible) {
  endForm.hidden = !visible;
  endBtn.hidden = visible;
  endCodeInput.value = '';
  if (visible) endCodeInput.focus();
}

endBtn.addEventListener('click', () => showEndForm(true));
document.getElementById('end-cancel').addEventListener('click', () => showEndForm(false));

endForm.addEventListener('submit', (e) => {
  e.preventDefault();
  statusEl.textContent = 'Ending the game…';
  socket.emit('end_game', { code: endCodeInput.value.trim() }, (res) => {
    if (!res.ok) {
      statusEl.textContent = `Refused: ${res.error}`;
      endCodeInput.value = '';
      return;
    }
    showEndForm(false);
    statusEl.textContent = 'Game ended. Players join again for the next game.';
  });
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
