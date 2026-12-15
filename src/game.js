// Game logic. No sockets or logging here, so it can be tested with plain node.

import { randomInt } from 'node:crypto';
import { exportClock, importClock, leftMs, resetClock, resumeClock, startClock, stopClock } from './clock.js';
import { killCooldownMs } from './settings.js';

// 1 imposter + at least 2 crewmates: with only 1 crewmate the imposter would win at once (H2).
export const MIN_PLAYERS = 3;

// K6: the most imposters a game of n players can have (the host chooses 1..this): 3-6 players -> 1,
// 7-9 -> 2, 10-12 -> 3. Keeps the crew clearly bigger than the imposters at the start.
export function maxImposters(n) {
  return Math.max(1, Math.floor((n - 1) / 3));
}

const MEETING_ERROR = 'Emergency meeting in progress';
const HOST_PAUSE_ERROR = 'The host paused the game';

// 'lobby' = waiting for players, 'playing' = game in progress, 'over' = game ended (H2),
// until the host presses "End game" (H4), which goes back to an empty lobby.
let state = 'lobby';
let result = null; // once over: { winner: 'imposter' | 'crewmates', reason }
let imposterIds = new Set(); // K6: playerIds of the imposters (1 or more)
let participants = new Set(); // playerIds of who is in the current game
let dead = new Set(); // playerIds killed in the current game
let ejected = new Set(); // J3: the dead ones who were voted out (subset of dead), so a reload says so
let lastKillAt = new Map(); // K6: imposter playerId -> time (ms) of their last kill (each imposter has their own cooldown)
// J2: an emergency meeting is on (src/meeting.js), or K7: the host paused the game. Either way: no kills,
// no missions, the clock is stopped. Only one at a time (a meeting can't start during a host pause and
// the host can't pause during a meeting).
let paused = false;
let pausedAt = null; // time (ms) the pause began
let pauseReason = null; // 'meeting' | 'host' while paused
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

// Starts the game with `players` (the ready ones): picks the imposters, deals the missions
// (`missionIds`, see dealMissions) and starts the clock (J1). K6: `imposters` = how many (default 1, at most
// maxImposters); `chosen` = playerIds the host picked as imposters (the rest are drawn at random).
// `now` can be passed in for tests. Returns { ok: true, imposters: [player] } or { ok: false, error }.
export function startGame(players, missionIds = [], { imposters = 1, chosen = [] } = {}, now = Date.now()) {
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
  const max = maxImposters(players.length);
  if (!Number.isInteger(imposters) || imposters < 1) return { ok: false, error: 'Choose at least 1 imposter' };
  if (imposters > max) {
    return { ok: false, error: `At most ${max} imposter${max > 1 ? 's' : ''} for ${players.length} players` };
  }
  const wanted = [...new Set(chosen)];
  if (wanted.length > imposters) return { ok: false, error: `You picked ${wanted.length} imposters but asked for ${imposters}` };
  if (!wanted.every((id) => players.some((p) => p.playerId === id))) {
    return { ok: false, error: 'A player you picked as imposter is not ready' };
  }
  const drawn = shuffle(players.filter((p) => !wanted.includes(p.playerId)))
    .slice(0, imposters - wanted.length)
    .map((p) => p.playerId);
  imposterIds = new Set([...wanted, ...drawn]);
  participants = new Set(players.map((p) => p.playerId));
  dead = new Set();
  ejected = new Set();
  lastKillAt = new Map();
  result = null;
  allMissionIds = [...missionIds];
  missions = dealMissions(players.map((p) => p.playerId), imposterIds, allMissionIds);
  activeMission = new Map();
  paused = false;
  pausedAt = null;
  pauseReason = null;
  state = 'playing';
  startClock(now);
  return { ok: true, imposters: players.filter((p) => imposterIds.has(p.playerId)) };
}

// J2: an emergency meeting starts (reason 'meeting'), or K7: the host pauses (reason 'host'): the clock
// stops and missions being played are dropped (to be scanned again afterwards). Kills and missions are
// refused until resumeGame. Returns false if the game wasn't running (or was already paused).
export function pauseGame(now = Date.now(), reason = 'meeting') {
  if (state !== 'playing' || paused) return false;
  paused = true;
  pausedAt = now;
  pauseReason = reason;
  stopClock(now);
  activeMission = new Map();
  return true;
}

// J2: the meeting is over (reason 'meeting'), or K7: the host resumes (reason 'host'). Only the one who
// paused can resume. The kill cooldown was frozen too: it goes on from where it was.
// Returns false if there was nothing to resume.
export function resumeGame(now = Date.now(), reason = 'meeting') {
  if (!paused || pauseReason !== reason) return false;
  for (const [id, at] of lastKillAt) lastKillAt.set(id, at + Math.max(0, now - pausedAt));
  paused = false;
  pausedAt = null;
  pauseReason = null;
  if (state === 'playing') resumeClock(now);
  return true;
}

export function isPaused() {
  return paused;
}

// 'meeting' | 'host' while paused, otherwise null.
export function getPauseReason() {
  return paused ? pauseReason : null;
}

// What a refused kill / mission says while paused.
function pausedError() {
  return pauseReason === 'host' ? HOST_PAUSE_ERROR : MEETING_ERROR;
}

// H2: call after something that can end the game (a kill, a finished mission) and every second
// for the clock (src/ticker.js). If it ends, the state becomes 'over' and the result is returned:
// { winner, reason }. Otherwise null.
// Rules: the imposters win when they are as many as the crewmates still alive (with one imposter: only
// one crewmate is left); the crewmates win when every crewmate mission is done (I6) or when no imposter is
// left (voted out, J3); the imposters win when the time runs out (J1). K6: several imposters.
export function checkGameOver(now = Date.now()) {
  if (state !== 'playing') return null;
  const aliveImposters = getAliveImposterIds().length;
  if (imposterIds.size && aliveImposters === 0) {
    // K8: an imposter can also be taken out by the host.
    const single = [...imposterIds][0];
    const reason =
      imposterIds.size > 1 ? 'All the imposters are out' : ejected.has(single) ? 'The imposter was voted out' : 'The host removed the imposter';
    return endWith('crewmates', reason, now);
  }
  if (countAliveCrewmates().alive <= aliveImposters) {
    return endWith('imposter', aliveImposters === 1 ? 'Only one crewmate is left' : 'The imposters now equal the crewmates', now);
  }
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
  imposterIds = new Set();
  participants = new Set();
  dead = new Set();
  ejected = new Set();
  lastKillAt = new Map();
  allMissionIds = [];
  missions = new Map();
  activeMission = new Map();
  paused = false;
  pausedAt = null;
  pauseReason = null;
  resetClock();
}

// { winner, reason } once the game is over, otherwise null.
export function getResult() {
  return result;
}

// K6: the imposters' playerIds (all of them, alive or not).
export function getImposterIds() {
  return [...imposterIds];
}

export function isImposter(playerId) {
  return imposterIds.has(playerId);
}

// The imposters still alive in this game.
export function getAliveImposterIds() {
  return [...imposterIds].filter((id) => isAlive(id));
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

// J3: dead because the meeting voted them out (not killed).
export function wasEjected(playerId) {
  return ejected.has(playerId);
}

// H1: crewmates still alive in the current game. total = crewmates at the start.
// Returns { alive, total } (both 0 in the lobby).
export function countAliveCrewmates() {
  let alive = 0;
  let total = 0;
  for (const id of participants) {
    if (imposterIds.has(id)) continue;
    total++;
    if (!dead.has(id)) alive++;
  }
  return { alive, total };
}

// Milliseconds left before this imposter may kill again (0 = ready). Each imposter has their own
// cooldown (K6). Frozen during a meeting (J2).
export function cooldownLeftMs(playerId, now = Date.now()) {
  const at = lastKillAt.get(playerId);
  if (at === undefined) return 0;
  return Math.max(0, at + killCooldownMs() - (paused ? pausedAt : now));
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
  if (paused) return { ok: false, error: pausedError() };
  // Crewmates scan mission QR codes; they can never kill.
  if (!imposterIds.has(scannerId)) return { ok: false, error: 'Nothing to do with this QR code' };

  if (!target || !participants.has(target.playerId)) return { ok: false, error: 'QR code not recognized' };
  if (target.playerId === scannerId) return { ok: false, error: "That's your own badge" };
  if (imposterIds.has(target.playerId)) return { ok: false, error: `${target.name} is an imposter too` };
  if (dead.has(target.playerId)) return { ok: false, error: `${target.name} is already dead` };

  const left = cooldownLeftMs(scannerId, now);
  if (left > 0) {
    return { ok: false, error: `Kill cooldown: wait ${Math.ceil(left / 1000)}s`, cooldownLeftMs: left };
  }

  lastKillAt.set(scannerId, now);
  return { ok: true, added: markDead(target.playerId) };
}

// J3: the meeting voted this player out. Same as a kill for the game (dead, missions handed on),
// but the kill cooldown doesn't move. Returns { ok: true, added } or { ok: false, error }.
export function eject(playerId) {
  if (!isAlive(playerId)) return { ok: false, error: 'Not alive in this game' };
  const added = markDead(playerId);
  ejected.add(playerId);
  return { ok: true, added };
}

// K8: the host marks a player dead (e.g. a real-life kill whose scan didn't work, or a player who has to
// leave). Same as a kill for the game (dead, missions handed on), but no imposter's cooldown moves.
// Returns { ok: true, added } or { ok: false, error }.
export function hostKill(playerId) {
  const no = hostActionRefusal(playerId);
  if (no) return no;
  if (dead.has(playerId)) return { ok: false, error: 'This player is already dead' };
  return { ok: true, added: markDead(playerId) };
}

// K8: the host brings a dead player back (e.g. a kill by mistake). They play on with the missions they
// still have: the unfinished ones went to others when they died, so the team total doesn't change.
// Returns { ok: true } or { ok: false, error }.
export function revive(playerId) {
  const no = hostActionRefusal(playerId);
  if (no) return no;
  if (!dead.has(playerId)) return { ok: false, error: 'This player is not dead' };
  dead.delete(playerId);
  ejected.delete(playerId);
  return { ok: true };
}

function hostActionRefusal(playerId) {
  if (state === 'over') return { ok: false, error: 'The game is over' };
  if (state !== 'playing') return { ok: false, error: 'No game in progress' };
  if (!playerId || !participants.has(playerId)) return { ok: false, error: 'No player with this badge in the game' };
  return null;
}

// A player dies (kill, vote or host): their unfinished missions go to others (I7). Returns what moved.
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
    imposterIds: [...imposterIds],
    participants: [...participants],
    dead: [...dead],
    ejected: [...ejected],
    lastKillAt: Object.fromEntries(lastKillAt), // clock times, so the cooldowns keep running through a restart
    result,
    allMissionIds,
    missions: Object.fromEntries(missions),
    activeMission: Object.fromEntries(activeMission),
    clock: exportClock(),
    paused,
    pausedAt,
    pauseReason,
  };
}

// G2: put back the game from the save file.
export function importGame(data) {
  state = ['playing', 'over'].includes(data?.state) ? data.state : 'lobby';
  result = data?.result ?? null;
  // Saves from before K6 have one `imposterPlayerId` and a single `lastKillAt` time.
  imposterIds = new Set(data?.imposterIds ?? (data?.imposterPlayerId ? [data.imposterPlayerId] : []));
  participants = new Set(data?.participants ?? []);
  dead = new Set(data?.dead ?? []);
  ejected = new Set(data?.ejected ?? []);
  lastKillAt = new Map(
    typeof data?.lastKillAt === 'number'
      ? [...imposterIds].slice(0, 1).map((id) => [id, data.lastKillAt])
      : Object.entries(data?.lastKillAt ?? {}),
  );
  allMissionIds = data?.allMissionIds ?? [];
  missions = new Map(Object.entries(data?.missions ?? {}));
  activeMission = new Map(Object.entries(data?.activeMission ?? {}));
  paused = data?.paused === true;
  pausedAt = data?.pausedAt ?? null;
  // Saves from before K7: a pause could only be a meeting.
  pauseReason = paused ? (data?.pauseReason === 'host' ? 'host' : 'meeting') : null;
  importClock(data?.clock);
  // A game saved before the clock existed (J1): its time starts now.
  if (state === 'playing' && !data?.clock) startClock();
}

// G3: a recovery gave this player a new playerId; their role, death and missions follow them.
export function changeGamePlayerId(oldId, newId) {
  for (const set of [imposterIds, participants, dead, ejected]) {
    if (set.delete(oldId)) set.add(newId);
  }
  for (const map of [missions, activeMission, lastKillAt]) {
    if (map.has(oldId)) {
      map.set(newId, map.get(oldId));
      map.delete(oldId);
    }
  }
}

// 'imposter' or 'crewmate' for someone in the current game, otherwise null.
export function getRoleOf(playerId) {
  if (!participants.has(playerId)) return null;
  return imposterIds.has(playerId) ? 'imposter' : 'crewmate';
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
// gets at least 1 (some missions are on two lists). Each imposter gets a fake list of the same size.
// Returns Map<playerId, [{ id, done }]>.
function dealMissions(playerIds, imposters, missionIds) {
  const lists = new Map(playerIds.map((id) => [id, []]));
  const crew = shuffle(playerIds.filter((id) => !imposters.has(id)));
  if (!missionIds.length || !crew.length) return lists;
  const deck = shuffle(missionIds);
  const deals = Math.max(deck.length, crew.length);
  for (let i = 0; i < deals; i++) {
    lists.get(crew[i % crew.length]).push({ id: deck[i % deck.length], done: false });
  }
  const fakeCount = Math.ceil(deals / crew.length);
  for (const imposterId of imposters) {
    lists.set(imposterId, shuffle(missionIds).slice(0, fakeCount).map((id) => ({ id, done: false })));
  }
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
  if (paused) return { ok: false, error: pausedError() };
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
  if (paused) return { ok: false, error: pausedError() };
  if (activeMission.get(playerId) !== missionId) return { ok: false, error: 'Scan the mission QR code first' };
  const entry = (missions.get(playerId) ?? []).find((m) => m.id === missionId);
  if (!entry || entry.done) return { ok: false, error: 'Already done' };
  entry.done = true;
  activeMission.delete(playerId);
  return { ok: true, counted: !imposterIds.has(playerId) };
}

// I6: team progress over the crewmates' lists: { done, total }. A dead crewmate keeps only the
// missions they finished (the rest moved to others), so nothing is counted twice.
export function missionProgress() {
  let done = 0;
  let total = 0;
  for (const id of participants) {
    if (imposterIds.has(id)) continue;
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
      (id) => !imposterIds.has(id) && isAlive(id) && !(missions.get(id) ?? []).some((m) => m.id === missionId),
    );
    if (!takers.length) continue;
    const fewest = Math.min(...takers.map(leftOf));
    const best = takers.filter((id) => leftOf(id) === fewest);
    const taker = best[randomInt(best.length)];
    if (!missions.has(taker)) missions.set(taker, []);
    missions.get(taker).push({ id: missionId, done: false });
    added.push({ playerId: taker, missionId });
  }
  if (added.length) {
    for (const imposterId of getAliveImposterIds()) {
      const fakeList = missions.get(imposterId) ?? [];
      const options = allMissionIds.filter((id) => !fakeList.some((m) => m.id === id));
      if (!options.length) continue;
      const missionId = options[randomInt(options.length)];
      fakeList.push({ id: missionId, done: false });
      missions.set(imposterId, fakeList);
      added.push({ playerId: imposterId, missionId });
    }
  }
  return added;
}
