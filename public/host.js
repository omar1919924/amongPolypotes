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
  gameOver = Boolean(game?.result);
  if (game) renderHostGame(game, acceptRecovery);
  else showEndForm(null); // back in the lobby (e.g. another host page ended the game)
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

// --- H4: End game / H5: New game with the same players ---------------------------
// Both ask for the host code again while a game is being played. After game over, "New game"
// goes at once (nothing left to lose).

const endBtn = document.getElementById('end-btn');
const restartBtn = document.getElementById('restart-btn');
const endForm = document.getElementById('end-form');
const endCodeInput = document.getElementById('end-code');
let gameOver = false;

const ACTIONS = {
  end: {
    text: 'Type the host code to end the game. Everyone goes back to the lobby and has to join again.',
    confirm: 'Confirm: end the game',
    event: 'end_game',
    busy: 'Ending the game…',
    done: () => 'Game ended. Players join again for the next game.',
  },
  restart: {
    text: 'Type the host code to stop this game and start a new one with the same players. They keep their names and scan a badge again.',
    confirm: 'Confirm: new game',
    event: 'restart_game',
    busy: 'Preparing a new game…',
    done: (res) => `New game: ${res.playerCount} players back in the lobby. They scan a badge, then press Start.`,
  },
};

// action: 'end', 'restart', or null to hide the form.
function showEndForm(action) {
  endForm.hidden = !action;
  endBtn.hidden = Boolean(action);
  restartBtn.hidden = Boolean(action);
  endCodeInput.value = '';
  if (!action) return;
  endForm.dataset.action = action;
  document.getElementById('end-text').textContent = ACTIONS[action].text;
  document.getElementById('end-confirm').textContent = ACTIONS[action].confirm;
  endCodeInput.focus();
}

function runAction(action, code) {
  const a = ACTIONS[action];
  statusEl.textContent = a.busy;
  socket.emit(a.event, { code }, (res) => {
    if (!res.ok) {
      statusEl.textContent = `Refused: ${res.error}`;
      endCodeInput.value = '';
      return;
    }
    showEndForm(null);
    statusEl.textContent = a.done(res);
  });
}

endBtn.addEventListener('click', () => showEndForm('end'));
restartBtn.addEventListener('click', () => {
  if (gameOver) runAction('restart', hostCode);
  else showEndForm('restart');
});
document.getElementById('end-cancel').addEventListener('click', () => showEndForm(null));

endForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runAction(endForm.dataset.action, endCodeInput.value.trim());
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
