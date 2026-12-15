// Host page: log in with the host code, watch who is waiting / ready, and start the game.
// During the game: who is connected / dead / disconnected, and accept badge-scan recoveries (G3).
// Any time: set the room of each mission's QR code (I8).

import { initTabs } from './hostTabs.js';
import { renderHostLobby } from './hostLobby.js';
import { renderHostGame } from './hostGame.js';
import { renderHostMissions } from './hostMissions.js';
import { renderHostSettings } from './hostSettings.js';
import { initHostAdmin, renderHostBadges } from './hostAdmin.js';
import { keepScreenOn } from './wakeLock.js';
import { initHostControl, renderHostControl } from './hostControl.js';
import { renderHostBans } from './hostBans.js';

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
socket.on('host_lobby', (lobby) => renderHostLobby(lobby, banPlayer));

// K9: ban a player from the lobby; the "Banned players" panel lists them with Unban.
socket.on('host_bans', (bans) => renderHostBans(bans, unbanPlayer));

function banPlayer({ name, handle }) {
  if (!confirm(`Ban ${name}? They leave the lobby, their badge is free again, and this browser can't join until you unban it.`)) return;
  socket.emit('host_ban', { code: hostCode, handle }, (res) => {
    statusEl.textContent = res.ok ? `${name} is banned (see "Banned players")` : `Refused: ${res.error}`;
  });
}

function unbanPlayer({ id, name }) {
  socket.emit('host_unban', { code: hostCode, id }, (res) => {
    statusEl.textContent = res.ok ? `${name} is unbanned: they can join again` : `Refused: ${res.error}`;
  });
}

// null in the lobby; during a game { connected, dead, disconnected }.
socket.on('host_game', (game) => {
  lobbyView.hidden = Boolean(game);
  gameView.hidden = !game;
  gameOver = Boolean(game?.result);
  if (game) {
    renderHostGame(game, { onAccept: acceptRecovery, onKill: killPlayer, onRevive: revivePlayer });
    renderHostControl(game); // K7
  }
  else showEndForm(null); // back in the lobby (e.g. another host page ended the game)
});

// I8: where each mission's QR code is. Sent after login and after every change.
socket.on('host_missions', (missions) => renderHostMissions(missions, saveMissionLocation));

function saveMissionLocation(missionId, location) {
  return new Promise((resolve) => {
    socket.emit('set_mission_location', { code: hostCode, missionId, location }, (res) => {
      statusEl.textContent = res.ok ? `Saved: the mission is at "${res.location}"` : `Refused: ${res.error}`;
      resolve(res);
    });
  });
}

// K3: badges + printing. host_badges = { count, editable }.
socket.on('host_badges', renderHostBadges);
initHostAdmin({ socket, getCode: () => hostCode, say: (text) => (statusEl.textContent = text) });

// K7: Pause / Resume and +1 / +5 min during a game.
initHostControl({ socket, getCode: () => hostCode, say: (text) => (statusEl.textContent = text) });

// K2: game settings. Sent after login, after a change, and when the game starts/ends (editable flag).
socket.on('host_settings', (payload) => renderHostSettings(payload, saveSettings));

function saveSettings(settings) {
  return new Promise((resolve) => {
    socket.emit('set_settings', { code: hostCode, settings }, (res) => {
      statusEl.textContent = res.ok ? 'Settings saved. The next game uses them.' : `Refused: ${res.error}`;
      resolve(res);
    });
  });
}

function acceptRecovery(badgeNumber) {
  statusEl.textContent = `Accepting badge #${badgeNumber}…`;
  socket.emit('approve_recovery', { code: hostCode, badgeNumber }, (res) => {
    statusEl.textContent = res.ok ? res.message : `Refused: ${res.error}`;
  });
}

// K8: the host kills / revives a player (asked to confirm: the player's phone changes at once).
function killPlayer({ name, badgeNumber }) {
  if (!confirm(`Kill #${badgeNumber} ${name}? Their phone shows the death screen and their missions go to others.`)) return;
  socket.emit('host_kill', { code: hostCode, badgeNumber }, (res) => {
    statusEl.textContent = res.ok ? `${name} is now dead` : `Refused: ${res.error}`;
  });
}

function revivePlayer({ name, badgeNumber }) {
  if (!confirm(`Bring #${badgeNumber} ${name} back to life?`)) return;
  socket.emit('host_revive', { code: hostCode, badgeNumber }, (res) => {
    statusEl.textContent = res.ok ? `${name} is alive again` : `Refused: ${res.error}`;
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
    keepScreenOn(); // K1: the host page must not go to sleep during a game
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
