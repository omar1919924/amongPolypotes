import { getPlayerId, setPlayerId } from './identity.js';
import { initRecover, setRecoverVisible, showRecoverMessage } from './recover.js';
import { renderPlayerList } from './playerList.js';
import { showRole } from './role.js';
import { showBadgeError, showBadgeStatus } from './badge.js';
import { initScanner, openScanner, setScannerVisible } from './scanner.js';
import { showDead } from './death.js';
import { initJoinForm, showJoined } from './join.js';
import { startCooldown, stopCooldown } from './cooldown.js';
import { showCrewCount } from './crewCount.js';
import { showGameOver } from './gameOver.js';

const playerId = getPlayerId();

// `io` comes from /socket.io/socket.io.js, which Socket.IO serves automatically.
// `auth` is sent to the server with every (re)connection.
const socket = io({ auth: { playerId } });

const statusEl = document.getElementById('status');
const scanResultEl = document.getElementById('scan-result');
document.getElementById('player-id').textContent = playerId;

// What a scan means: 'checkin' (lobby: claim my badge), 'game' (during a game),
// or 'recover' (G3: this phone lost its ID; scan my badge to get back in).
let scanMode = 'checkin';
let myName = ''; // stays '' until the server knows this phone as a player
let myRole = null; // 'imposter' / 'crewmate' / 'spectator' during or after a game
let dead = false;
let gameState = 'lobby';

socket.on('connect', () => socket.emit('ping'));
socket.on('pong', () => console.log('pong')); // connection check (A3), kept out of the page

socket.on('player_list', renderPlayerList);

// --- Page state ------------------------------------------------------------

// Sets up the whole page from the server's view of this player:
// { name, badgeNumber, role, cooldownLeftMs? } — role is null in the lobby.
function applyPlayerState({ name, badgeNumber, role, cooldownLeftMs }) {
  myName = name;
  setRecoverVisible(false);
  statusEl.textContent = `Joined as ${name}`;
  showBadgeStatus(badgeNumber);
  if (role) {
    applyRole(role);
    if (cooldownLeftMs) startCooldown(cooldownLeftMs); // imposter reloaded mid-cooldown
  } else {
    scanMode = 'checkin';
    showJoined(name, { canChangeName: true });
    setScannerVisible(!badgeNumber); // still needs to scan a badge
  }
}

// During a game. Everyone in it keeps the scanner (imposter: kill, crewmates: missions later),
// so having a camera button doesn't give the imposter away. Spectators don't get it.
function applyRole(role) {
  myRole = role;
  showRole({ role });
  scanMode = 'game';
  showJoined(myName, { canChangeName: false });
  setScannerVisible(role !== 'spectator' && !dead);
}

// G1: after a reload/reconnect, the server recognizes us and sends our state back.
socket.on('welcome_back', applyPlayerState);

// The host pressed Start.
socket.on('role', ({ role }) => applyRole(role));

// H1: how many crewmates are still alive (on start, after each kill, on reconnect).
socket.on('crew_count', showCrewCount);

// H3: the game ended. Everything stops; the end screen covers the page (victory/defeat by role).
socket.on('game_over', (result) => {
  stopCooldown();
  setScannerVisible(false); // also turns the camera off
  showGameOver(result, myRole);
});

// H4: the host ended the game and the server forgot every player. Reloading shows
// a fresh join page (same playerId, but the server no longer knows it).
socket.on('game_reset', () => location.reload());

socket.on('you_died', (data) => {
  dead = true;
  stopCooldown();
  showDead(data);
  setScannerVisible(false); // also turns the camera off
});

// --- Joining ---------------------------------------------------------------

initJoinForm((name) => {
  statusEl.textContent = 'Joining…';
  // The server answers whether we got in (e.g. refused if a game is in progress).
  socket.emit('join', name, (res) => {
    if (res.ok) applyPlayerState(res);
    else statusEl.textContent = res.error;
  });
});

// --- Getting back in (G3) --------------------------------------------------

// Sent on connect and when the game starts. A phone the server doesn't know
// (its ID was lost) is offered to scan its badge during a game.
socket.on('game_state', ({ state }) => {
  gameState = state;
  setRecoverVisible(gameState === 'playing' && !myName);
});

initRecover(() => {
  scanMode = 'recover';
  showRecoverMessage('');
  setScannerVisible(true);
  openScanner();
});

function onRecoverScan(token) {
  showRecoverMessage('Checking badge…');
  socket.emit('recover_request', token, (res) => {
    showRecoverMessage(res.ok ? res.message : `❌ ${res.error}`);
    if (res.ok) setScannerVisible(false);
  });
}

// The host accepted: this phone becomes that player. Reloading reconnects with the
// new ID, and the server sends everything back (welcome_back).
socket.on('recovered', ({ playerId }) => {
  if (!setPlayerId(playerId)) {
    showRecoverMessage('This browser blocks saving data (private mode?). Try a normal tab.');
    return;
  }
  location.reload();
});

// --- Scanning --------------------------------------------------------------

initScanner({
  onScan: (text) => {
    if (scanMode === 'game') return onGameScan(text);
    if (scanMode === 'recover') return onRecoverScan(text);
    return onCheckinScan(text);
  },
});

// Lobby: a scanned QR code claims that badge.
function onCheckinScan(token) {
  showBadgeError('Checking badge…');
  socket.emit('claim_badge', token, (res) => {
    if (res.ok) {
      showBadgeStatus(res.badgeNumber);
      setScannerVisible(false);
    } else {
      showBadgeError(res.error);
    }
  });
}

// During a game: the server decides what the scan means (for the imposter, a kill).
function onGameScan(text) {
  scanResultEl.textContent = 'Checking…';
  scanResultEl.dataset.ok = '';
  socket.emit('game_scan', text, (res) => {
    scanResultEl.textContent = res.ok ? `✅ ${res.message}` : `❌ ${res.error}`;
    scanResultEl.dataset.ok = res.ok ? 'yes' : 'no';
    // F6: after a kill (or a scan refused during the cooldown), show/resync the countdown.
    if (res.cooldownLeftMs) startCooldown(res.cooldownLeftMs);
  });
}
