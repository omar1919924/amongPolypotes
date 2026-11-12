// Game logic. No sockets or logging here, so it can be tested with plain node.

import { randomInt } from 'node:crypto';
import { exportClock, importClock, leftMs, resetClock, resumeClock, startClock, stopClock } from './clock.js';

// 1 imposter + at least 2 crewmates: with only 1 crewmate the imposter would win at once (H2).
export const MIN_PLAYERS = 3;

// Time the imposter must wait between two kills. Set KILL_COOLDOWN_SECONDS to change it
// (e.g. 5 while testing).
export const KILL_COOLDOWN_MS = (Number(process.env.KILL_COOLDOWN_SECONDS) || 30) * 1000;

const MEETING_ERROR = 'Emergency meeting in progress';

// 'lobby' = waiting for players, 'playing' = game in progress, 'over' = game ended (H2),
// until the host presses "End game" (H4), which goes back to an empty lobby.
let state = 'lobby';
let result = null; // once over: { winner: 'imposter' | 'crewmates', reason }
let imposterPlayerId = null;
let participants = new Set(); // playerIds of who is in the current game
let dead = new Set(); // playerIds killed in the current game
let lastKillAt = null; // time (ms) of the last kill in the current game, or null
// J2: an emergency meeting is on (src/meeting.js): no kills, no missions, the clock is stopped.
let paused = false;
let pausedAt = null; // time (ms) the pause began
// Missions (I4–I7). Every mission is dealt to the crewmates at Start; the imposter gets a fake list.
let allMissionIds = []; // every mission of this game
let missions = new Map(); // playerId -> [{ id, done }]
let activeMission = new Map(); // playerId -> mission id scanned and being played

export function getGameState() {
  return state;
}

// Can someone join right now? During (or right after) a game, only people who were already
// in it may "join" again (e.g. after a refresh); newcomers are refused.
// Returns { ok: true } or { ok: false, error }.
export function canJoin(isAlreadyPlayer) {
  if (state !== 'lobby' && !isAlreadyPlayer) {
    const error = state === 'over' ? 'The game just ended. Wait for the next one.' : 'A game is in progress. Wait for the next one.';
    return { ok: false, error };
  }
  return { ok: true };
}

// Names can change in the lobby (e.g. to fix a typo), but are locked once the game starts.
export function canRename() {
  return state === 'lobby';
}

// Badges are scanned in the lobby, before the game. Returns { ok: true } or { ok: false, error }.
export function canClaimBadge() {
  if (state !== 'lobby') {
    return { ok: false, error: 'Badges are scanned in the lobby, before the next game.' };
  }
  return { ok: true };
}

// Starts the game with `players` (the ready ones): picks 1 random imposter and deals the missions
// (`missionIds`, see dealMissions) and starts the clock (J1). `now` can be passed in for tests.
// Returns { ok: true, imposter } or { ok: false, error }.
export function startGame(players, missionIds = [], now = Date.now()) {
  if (state === 'playing') {
    return { ok: false, error: 'The game has already started' };
  }
  if (state === 'over') {
    return { ok: false, error: 'The last game is over: press "New game (same players)" or "End game" first' };
  }
  if (players.length < MIN_PLAYERS) {
    return {
      ok: false,
      error: `Need at least ${MIN_PLAYERS} ready players (now ${players.length})`,
    };
  }
  const imposter = players[randomInt(players.length)];
  imposterPlayerId = imposter.playerId;
  participants = new Set(players.map((p) => p.playerId));
  dead = new Set();
  lastKillAt = null;
  result = null;
  allMissionIds = [...missionIds];
  missions = dealMissions(players.map((p) => p.playerId), imposterPlayerId, allMissionIds);
  activeMission = new Map();
  paused = false;
  pausedAt = null;
  state = 'playing';
  startClock(now);
  return { ok: true, imposter };
}

// J2: an emergency meeting starts: the clock stops and missions being played are dropped
// (to be scanned again afterwards). Kills and missions are refused until resumeGame.
export function pauseGame(now = Date.now()) {
  if (state !== 'playing' || paused) return;
  paused = true;
  pausedAt = now;
  stopClock(now);
  activeMission = new Map();
}

// J2: the meeting is over. The kill cooldown was frozen too: it goes on from where it was.
export function resumeGame(now = Date.now()) {
  if (!paused) return;
  if (lastKillAt !== null) lastKillAt += Math.max(0, now - pausedAt);
  paused = false;
  pausedAt = null;
  if (state === 'playing') resumeClock(now);
}

export function isPaused() {
  return paused;
}

// H2: call after something that can end the game (a kill, a finished mission) and every second
// for the clock (src/ticker.js). If it ends, the state becomes 'over' and the result is returned:
// { winner, reason }. Otherwise null.
// Rules: the imposter wins when only one crewmate is left (one against one); the crewmates win
// when every crewmate mission is done (I6); the imposter wins when the time runs out (J1);
// the crewmates win when the meeting votes the imposter out (J3).
export function checkGameOver(now = Date.now()) {
  if (state !== 'playing') return null;
  if (imposterPlayerId && dead.has(imposterPlayerId)) return endWith('crewmates', 'The imposter was voted out', now);
  if (countAliveCrewmates().alive <= 1) return endWith('imposter', 'Only one crewmate is left', now);
  const { done, total } = missionProgress();
  if (total > 0 && done === total) return endWith('crewmates', 'All missions done', now);
  if (leftMs(now) <= 0) return endWith('imposter', 'Time ran out', now);
  return null;
}

function endWith(winner, reason, now) {
  state = 'over';
  result = { winner, reason };
  stopClock(now);
  return result;
}

// H4: the host ended the game (at any time, or after game over): back to an empty lobby.
export function resetGame() {
  state = 'lobby';
  result = null;
  imposterPlayerId = null;
  participants = new Set();
  dead = new Set();
  lastKillAt = null;
  allMissionIds = [];
  missions = new Map();
  activeMission = new Map();
  paused = false;
  pausedAt = null;
  resetClock();
}

// { winner, reason } once the game is over, otherwise null.
export function getResult() {
  return result;
}

export function getImposterId() {
  return imposterPlayerId;
}

// In the current game (alive or dead).
export function isParticipant(playerId) {
  return participants.has(playerId);
}

export function isAlive(playerId) {
  return participants.has(playerId) && !dead.has(playerId);
}

// Killed in the current game (stays true until the next game starts).
export function isDead(playerId) {
  return dead.has(playerId);
}

// H1: crewmates still alive in the current game. total = crewmates at the start.
// Returns { alive, total } (both 0 in the lobby).
export function countAliveCrewmates() {
  let alive = 0;
  let total = 0;
  for (const id of participants) {
    if (id === imposterPlayerId) continue;
    total++;
    if (!dead.has(id)) alive++;
  }
  return { alive, total };
}

// Milliseconds left before the imposter may kill again (0 = ready). Frozen during a meeting (J2).
export function cooldownLeftMs(now = Date.now()) {
  if (lastKillAt === null) return 0;
  return Math.max(0, lastKillAt + KILL_COOLDOWN_MS - (paused ? pausedAt : now));
}

// A player scanned a QR code during the game. `target` is the player whose badge it is
// (or null if the QR isn't a known badge). If it's a valid kill, the target is marked dead
// and the kill cooldown starts. `now` can be passed in for tests.
// Returns { ok: true, added } or { ok: false, error, cooldownLeftMs? }. added = the victim's
// missions handed to other players (see redistributeMissions).
export function tryKill(scannerId, target, now = Date.now()) {
  if (state === 'over') return { ok: false, error: 'The game is over' };
  if (state !== 'playing') return { ok: false, error: 'No game in progress' };
  if (!isAlive(scannerId)) return { ok: false, error: "You can't do that: you're not alive in this game" };
  if (paused) return { ok: false, error: MEETING_ERROR };
  // Crewmates will scan mission QR codes (not built yet); they can never kill.
  if (scannerId !== imposterPlayerId) return { ok: false, error: 'Nothing to do with this QR code' };

  if (!target || !participants.has(target.playerId)) return { ok: false, error: 'QR code not recognized' };
  if (target.playerId === scannerId) return { ok: false, error: "That's your own badge" };
  if (dead.has(target.playerId)) return { ok: false, error: `${target.name} is already dead` };

  const left = cooldownLeftMs(now);
  if (left > 0) {
    return { ok: false, error: `Kill cooldown: wait ${Math.ceil(left / 1000)}s`, cooldownLeftMs: left };
  }

  lastKillAt = now;
  return { ok: true, added: markDead(target.playerId) };
}

// J3: the meeting voted this player out. Same as a kill for the game (dead, missions handed on),
// but the kill cooldown doesn't move. Returns { ok: true, added } or { ok: false, error }.
export function eject(playerId) {
  if (!isAlive(playerId)) return { ok: false, error: 'Not alive in this game' };
  return { ok: true, added: markDead(playerId) };
}

// A player dies (kill or vote): their unfinished missions go to others (I7). Returns what moved.
function markDead(playerId) {
  dead.add(playerId);
  activeMission.delete(playerId);
  return redistributeMissions(playerId);
}

// J3: playerIds alive in the current game.
export function getAlivePlayerIds() {
  return [...participants].filter((id) => !dead.has(id));
}

// G2: what goes in the save file (Sets become arrays for JSON).
export function exportGame() {
  return {
    state,
    imposterPlayerId,
    participants: [...participants],
    dead: [...dead],
    lastKillAt, // a clock time, so the cooldown keeps running through a restart
    result,
    allMissionIds,
    missions: Object.fromEntries(missions),
    activeMission: Object.fromEntries(activeMission),
    clock: exportClock(),
    paused,
    pausedAt,
  };
}

// G2: put back the game from the save file.
export function importGame(data) {
  state = ['playing', 'over'].includes(data?.state) ? data.state : 'lobby';
  result = data?.result ?? null;
  imposterPlayerId = data?.imposterPlayerId ?? null;
  participants = new Set(data?.participants ?? []);
  dead = new Set(data?.dead ?? []);
  lastKillAt = data?.lastKillAt ?? null;
  allMissionIds = data?.allMissionIds ?? [];
  missions = new Map(Object.entries(data?.missions ?? {}));
  activeMission = new Map(Object.entries(data?.activeMission ?? {}));
  paused = data?.paused === true;
  pausedAt = data?.pausedAt ?? null;
  importClock(data?.clock);
  // A game saved before the clock existed (J1): its time starts now.
  if (state === 'playing' && !data?.clock) startClock();
}

// G3: a recovery gave this player a new playerId; their role, death and missions follow them.
export function changeGamePlayerId(oldId, newId) {
  if (imposterPlayerId === oldId) imposterPlayerId = newId;
  for (const set of [participants, dead]) {
    if (set.delete(oldId)) set.add(newId);
  }
  for (const map of [missions, activeMission]) {
    if (map.has(oldId)) {
      map.set(newId, map.get(oldId));
      map.delete(oldId);
    }
  }
}

// 'imposter' or 'crewmate' for someone in the current game, otherwise null.
export function getRoleOf(playerId) {
  if (!participants.has(playerId)) return null;
  return playerId === imposterPlayerId ? 'imposter' : 'crewmate';
}

// --- Missions (I4–I7) ---------------------------------------------------------

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// I4: every mission goes to a crewmate, dealt round-robin from a shuffled deck (8 missions,
// 3 crewmates -> 3/3/2). With more crewmates than missions the deck goes around again, so everyone
// gets at least 1 (some missions are on two lists). The imposter gets a fake list of the same size.
// Returns Map<playerId, [{ id, done }]>.
function dealMissions(playerIds, imposterId, missionIds) {
  const lists = new Map(playerIds.map((id) => [id, []]));
  const crew = shuffle(playerIds.filter((id) => id !== imposterId));
  if (!missionIds.length || !crew.length) return lists;
  const deck = shuffle(missionIds);
  const deals = Math.max(deck.length, crew.length);
  for (let i = 0; i < deals; i++) {
    lists.get(crew[i % crew.length]).push({ id: deck[i % deck.length], done: false });
  }
  const fakeCount = Math.ceil(deals / crew.length);
  lists.set(imposterId, shuffle(missionIds).slice(0, fakeCount).map((id) => ({ id, done: false })));
  return lists;
}

// [{ id, done }] for this player (a copy), [] if none.
export function getMissionsOf(playerId) {
  return (missions.get(playerId) ?? []).map((m) => ({ ...m }));
}

// I5: the player scanned a mission QR code. Returns { ok: true } (the phone opens the mission)
// or { ok: false, error }. Works the same for the imposter (fake list), so nobody can tell.
export function startMission(playerId, missionId) {
  if (state === 'over') return { ok: false, error: 'The game is over' };
  if (state !== 'playing') return { ok: false, error: 'No game in progress' };
  if (!isAlive(playerId)) return { ok: false, error: "You can't do that: you're not alive in this game" };
  if (paused) return { ok: false, error: MEETING_ERROR };
  const entry = (missions.get(playerId) ?? []).find((m) => m.id === missionId);
  if (!entry) return { ok: false, error: "This mission isn't on your list" };
  if (entry.done) return { ok: false, error: 'Already done' };
  activeMission.set(playerId, missionId);
  return { ok: true };
}

// I6: the player finished the mission they scanned. Returns { ok: true, counted } (counted = false
// for the imposter's fake missions) or { ok: false, error }.
export function finishMission(playerId, missionId) {
  if (state !== 'playing') return { ok: false, error: 'No game in progress' };
  if (!isAlive(playerId)) return { ok: false, error: "You can't do that: you're not alive in this game" };
  if (paused) return { ok: false, error: MEETING_ERROR };
  if (activeMission.get(playerId) !== missionId) return { ok: false, error: 'Scan the mission QR code first' };
  const entry = (missions.get(playerId) ?? []).find((m) => m.id === missionId);
  if (!entry || entry.done) return { ok: false, error: 'Already done' };
  entry.done = true;
  activeMission.delete(playerId);
  return { ok: true, counted: playerId !== imposterPlayerId };
}

// I6: team progress over the crewmates' lists: { done, total }. A dead crewmate keeps only the
// missions they finished (the rest moved to others), so nothing is counted twice.
export function missionProgress() {
  let done = 0;
  let total = 0;
  for (const id of participants) {
    if (id === imposterPlayerId) continue;
    for (const m of missions.get(id) ?? []) {
      total++;
      if (m.done) done++;
    }
  }
  return { done, total };
}

// I7: a crewmate died. Each of their unfinished missions goes to the alive crewmate with the fewest
// unfinished missions who doesn't already have it (dropped if nobody can take it). When something
// moved, the imposter gets one fake mission too, so their phone acts the same.
// Returns [{ playerId, missionId }] of every mission added.
function redistributeMissions(victimId) {
  const list = missions.get(victimId) ?? [];
  const unfinished = list.filter((m) => !m.done);
  missions.set(victimId, list.filter((m) => m.done));
  const added = [];
  const leftOf = (id) => (missions.get(id) ?? []).filter((m) => !m.done).length;
  for (const { id: missionId } of unfinished) {
    const takers = [...participants].filter(
      (id) => id !== imposterPlayerId && isAlive(id) && !(missions.get(id) ?? []).some((m) => m.id === missionId),
    );
    if (!takers.length) continue;
    const fewest = Math.min(...takers.map(leftOf));
    const best = takers.filter((id) => leftOf(id) === fewest);
    const taker = best[randomInt(best.length)];
    if (!missions.has(taker)) missions.set(taker, []);
    missions.get(taker).push({ id: missionId, done: false });
    added.push({ playerId: taker, missionId });
  }
  if (added.length && imposterPlayerId && isAlive(imposterPlayerId)) {
    const fakeList = missions.get(imposterPlayerId) ?? [];
    const options = allMissionIds.filter((id) => !fakeList.some((m) => m.id === id));
    if (options.length) {
      const missionId = options[randomInt(options.length)];
      fakeList.push({ id: missionId, done: false });
      missions.set(imposterPlayerId, fakeList);
      added.push({ playerId: imposterPlayerId, missionId });
    }
  }
  return added;
}
