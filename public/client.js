import { getDeviceKey, getPlayerId, resetPlayerId, setPlayerId } from './identity.js';
import { initRecover, setRecoverVisible, showRecoverMessage } from './recover.js';
import { renderPlayerList } from './playerList.js';
import { showRole } from './role.js';
import { showBadgeError, showBadgeStatus } from './badge.js';
import { initScanner, openScanner, setScannerVisible } from './scanner.js';
import { showDead } from './death.js';
import { initJoinForm, showJoined } from './join.js';
import { startCooldown, stopCooldown } from './cooldown.js';
import { showCrewCount } from './crewCount.js';
import { hideGameClock, showGameClock } from './gameClock.js';
import {
  hideMeeting,
  hideMeetingResult,
  initMeeting,
  setDeadMeetingLine,
  setMeetingButton,
  setMeetingButtonVisible,
  showDeadMeetingResult,
  showMeeting,
  showMeetingResult,
  updateMeeting,
} from './meeting.js';
import { showGameOver } from './gameOver.js';
import { highlightMission, setMissionsVisible, showMissions } from './missionList.js';
import { showMissionProgress } from './missionProgress.js';
import { closeMission, openMission } from './missionRunner.js';
import { notify } from './notify.js';
import { keepScreenOn, releaseScreen } from './wakeLock.js';
import { showPaused } from './pause.js';

const playerId = getPlayerId();

// `io` comes from /socket.io/socket.io.js, which Socket.IO serves automatically.
// `auth` is sent to the server with every (re)connection.
const socket = io({ auth: { playerId, deviceKey: getDeviceKey() } });

const statusEl = document.getElementById('status');
const scanResultEl = document.getElementById('scan-result');
document.getElementById('player-id').textContent = playerId;

// What a scan means: 'checkin' (lobby: claim my badge), 'game' (during a game),
// or 'recover' (G3: this phone lost its ID; scan my badge to get back in).
let scanMode = 'checkin';
let myName = ''; // stays '' until the server knows this phone as a player
let myRole = null; // 'imposter' / 'crewmate' / 'spectator' during or after a game
let myBadge = null; // my badge number once scanned (J3: to find my own vote in the table)
let dead = false;
let gameState = 'lobby';
let inMeeting = false; // J2: an emergency meeting is on (no scanner, no missions)
let banned = false; // K9: the host banned this browser (joining is refused until unbanned)
let hostPaused = false; // K7: the host paused the game (no scanner, no missions, no meeting button)

socket.on('connect', () => socket.emit('ping'));
socket.on('pong', () => console.log('pong')); // connection check (A3), kept out of the page

socket.on('player_list', renderPlayerList);

// --- Page state ------------------------------------------------------------

// Sets up the whole page from the server's view of this player:
// { name, badgeNumber, role, cooldownLeftMs? } — role is null in the lobby.
function applyPlayerState({ name, badgeNumber, role, cooldownLeftMs, partners }) {
  myName = name;
  myBadge = badgeNumber ?? null;
  setRecoverVisible(false);
  statusEl.textContent = `Joined as ${name}`;
  showBadgeStatus(badgeNumber);
  if (role) {
    applyRole(role, { partners });
    if (cooldownLeftMs) startCooldown(cooldownLeftMs); // imposter reloaded mid-cooldown
  } else {
    scanMode = 'checkin';
    showJoined(name, { canChangeName: true });
    setScannerVisible(!badgeNumber); // still needs to scan a badge
  }
}

// During a game. Everyone in it keeps the scanner (imposter: kill, crewmates: missions later),
// so having a camera button doesn't give the imposter away. Spectators don't get it.
function applyRole(role, { reveal = false, partners = [] } = {}) {
  myRole = role;
  if (role === 'imposter' || role === 'crewmate') keepScreenOn(); // K1: a locked screen drops the connection
  showRole({ role, partners }, { reveal });
  scanMode = 'game';
  showJoined(myName, { canChangeName: false });
  setScannerVisible(canPlay());
  setMissionsVisible(role !== 'spectator' && !dead);
  setMeetingButtonVisible(canPlay());
}

// In the game, alive, no meeting going on and not paused: the scanner and the emergency button are usable.
function canPlay() {
  return (myRole === 'imposter' || myRole === 'crewmate') && !dead && !inMeeting && !hostPaused && gameState !== 'over';
}

// G1: after a reload/reconnect, the server recognizes us and sends our state back.
socket.on('welcome_back', applyPlayerState);

// The host pressed Start: the role is shown for a few seconds, then hidden (public/role.js).
socket.on('role', ({ role, partners }) => applyRole(role, { reveal: true, partners }));

// H1: how many crewmates are still alive (on start, after each kill, on reconnect).
socket.on('crew_count', showCrewCount);

// J1: time left before the imposter wins (on start and on connect mid-game).
socket.on('game_clock', showGameClock);

// J2: my emergency button { inMs, used } (on start, on connect, after each meeting).
socket.on('meeting_button', setMeetingButton);
initMeeting({
  onCall: () => {
    socket.emit('call_meeting', null, (res) => {
      if (!res.ok) notify(`❌ ${res.error}`);
    });
  },
  // J3: target = a badge number or 'skip'. onRefused() gives the vote buttons back.
  onVote: (target, onRefused) => {
    socket.emit('cast_vote', { target }, (res) => {
      if (res.ok) return;
      notify(`❌ ${res.error}`);
      onRefused();
    });
  },
});

// J2/J3: someone called an emergency meeting: everything stops until it ends. Living players get
// the vote table; dead players keep their death screen, with one line about it.
// Also sent on connect while a meeting is on (meeting_started, or meeting_reveal once voting is over).
function enterMeeting(meeting) {
  const firstTime = !inMeeting;
  inMeeting = true;
  if (firstTime) {
    closeMission();
    setScannerVisible(false); // also turns the camera off
    setMeetingButtonVisible(false);
  }
  const inGame = myRole === 'imposter' || myRole === 'crewmate';
  if (!inGame) return; // spectators and unknown phones: nothing to do
  if (dead) {
    setDeadMeetingLine(meeting.phase === 'reveal' ? '🚨 Meeting: the votes are in…' : '🚨 Emergency meeting in progress');
  } else if (firstTime) {
    showMeeting(meeting, { badgeNumber: myBadge, canVote: true });
  } else {
    updateMeeting(meeting);
  }
}

socket.on('meeting_started', enterMeeting);
socket.on('meeting_votes', enterMeeting); // J3: someone voted: the table updates on every phone
socket.on('meeting_reveal', enterMeeting); // J3: voting over: the table freezes, result in 10 s

// J3: the result. Sent before you_died, so an ejected player sees it, then their death screen.
socket.on('meeting_ended', (result) => {
  inMeeting = false;
  hideMeeting();
  const inGame = myRole === 'imposter' || myRole === 'crewmate';
  if (dead) showDeadMeetingResult(result);
  else if (inGame) showMeetingResult(result);
  setScannerVisible(canPlay());
  setMeetingButtonVisible(canPlay());
});

// K7: the host paused / resumed the game. Paused: the mission being played closes (scan it again
// afterwards), the scanner and the emergency button go away. Also sent on connect while paused.
socket.on('game_paused', ({ paused }) => {
  hostPaused = paused;
  showPaused(paused);
  if (paused) {
    closeMission();
    stopCooldown(); // frozen on the server; it comes back with kill_cooldown on resume
  }
  // Only players in the game: a lost phone scanning its badge to get back in (G3) keeps its scanner.
  if (myRole !== 'imposter' && myRole !== 'crewmate') return;
  setScannerVisible(canPlay()); // also turns the camera off
  setMeetingButtonVisible(canPlay());
});

// J2/K7: the kill cooldown was frozen during the meeting or the pause: restart the imposter's countdown.
socket.on('kill_cooldown', ({ cooldownLeftMs }) => startCooldown(cooldownLeftMs));

// I4: my own mission list (on start, on connect, after a change). I6: the team progress.
socket.on('my_missions', showMissions);
socket.on('mission_progress', showMissionProgress);

// I7: a dead crewmate's mission was added to my list.
socket.on('mission_added', ({ id, title, location }) => {
  notify(`📋 New mission added: ${title} (📍 ${location})`);
  highlightMission(id);
});

// H3: the game ended. Everything stops; the end screen covers the page (victory/defeat by role).
socket.on('game_over', (result) => {
  releaseScreen();
  closeMission();
  stopCooldown();
  hideGameClock();
  hideMeeting();
  hideMeetingResult();
  showPaused(false);
  setDeadMeetingLine(null);
  setMeetingButtonVisible(false);
  setScannerVisible(false); // also turns the camera off
  showGameOver(result, myRole);
});

// H4: the host ended the game and the server forgot every player. Reloading shows
// a fresh join page (same playerId, but the server no longer knows it).
socket.on('game_reset', () => location.reload());

// H5: new game with the same players. Reloading brings the lobby back (name kept, badge to scan).
socket.on('game_restart', () => location.reload());

// K8: the host brought this dead player back. Reloading rebuilds the page alive (welcome_back, missions…).
socket.on('revived', () => location.reload());

socket.on('you_died', (data) => {
  dead = true;
  closeMission();
  setMissionsVisible(false);
  stopCooldown();
  showDead(data);
  setMeetingButtonVisible(false);
  setScannerVisible(false); // also turns the camera off
});

// --- Joining ---------------------------------------------------------------

initJoinForm((name) => {
  statusEl.textContent = 'Joining…';
  // The server answers whether we got in (e.g. refused if a game is in progress).
  socket.emit('join', name, (res) => {
    if (res.ok) {
      banned = false; // the host unbanned this browser
      applyPlayerState(res);
    } else statusEl.textContent = res.error;
  });
});

// --- Getting back in (G3) --------------------------------------------------

// Sent on connect and when the game starts. A phone the server doesn't know
// (its ID was lost) is offered to scan its badge during a game.
socket.on('game_state', ({ state }) => {
  gameState = state;
  setRecoverVisible(gameState === 'playing' && !myName && !banned);
});

// K9: the host banned this browser. A page still showing the player reloads to a clean join page (the server
// sends 'banned' again on connect); the join page then says why. Joining stays refused until the host unbans.
socket.on('banned', () => {
  if (myName) return location.reload();
  banned = true;
  setRecoverVisible(false);
  statusEl.textContent = "You can't join this game. Ask the host.";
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

// One player = one device: this player is used on another device (second device with the same ID,
// or the host accepted this badge on another phone). This page drops the ID and reloads as a new
// phone; the note survives the reload so the player knows why.
const MOVED_KEY = 'badgeMoved';
socket.on('badge_moved', () => {
  try {
    sessionStorage.setItem(MOVED_KEY, '1');
  } catch {}
  if (resetPlayerId()) location.reload();
});
try {
  if (sessionStorage.getItem(MOVED_KEY)) {
    sessionStorage.removeItem(MOVED_KEY);
    // The recover box only shows during a game, so in the lobby the note goes in the status line.
    const note = 'This player is already used on another device. Ask the host if that is wrong.';
    showRecoverMessage(note);
    statusEl.textContent = note;
  }
} catch {}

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
      myBadge = res.badgeNumber;
      showBadgeStatus(res.badgeNumber);
      setScannerVisible(false);
    } else {
      showBadgeError(res.error);
    }
  });
}

// During a game: the server decides what the scan means (for the imposter, a kill).
function onGameScan(text) {
  showScanResult('Checking…', '');
  socket.emit('game_scan', text, (res) => {
    showScanResult(res.ok ? `✅ ${res.message}` : `❌ ${res.error}`, res.ok ? 'yes' : 'no');
    // I5: a mission QR code on my list: play it. Finishing it tells the server (I6).
    if (res.mission) startMission(res.mission);
    // F6: after a kill (or a scan refused during the cooldown), show/resync the countdown.
    if (res.cooldownLeftMs) startCooldown(res.cooldownLeftMs);
  });
}

// The scan result clears itself: "You killed X" must not stay on the imposter's screen for others to read.
const SCAN_RESULT_MS = 5000;
let scanResultTimer = null;
function showScanResult(text, ok) {
  clearTimeout(scanResultTimer);
  scanResultEl.textContent = text;
  scanResultEl.dataset.ok = ok;
  if (ok) scanResultTimer = setTimeout(() => (scanResultEl.textContent = ''), SCAN_RESULT_MS);
}

// I5/I6: play a mission; when it's won, the server counts it.
function startMission(missionId) {
  openMission(missionId, {
    onDone: () => {
      socket.emit('mission_done', { missionId }, (res) => {
        if (!res.ok) notify(`❌ ${res.error}`);
      });
    },
  }).catch((err) => {
    showScanResult(`❌ ${err.message}`, 'no');
  });
}
