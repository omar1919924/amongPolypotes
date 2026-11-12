// J2/J3: emergency meetings. Any living player (imposter too) can call one; while it lasts the game
// is paused (src/game.js: clock stopped, no kills, no missions). Living players vote (publicly) for
// who they think is the imposter; the most-voted one is ejected. No sockets here, so it can be
// tested with plain node. Times that say "game time" are read on the game clock, which doesn't
// move during a meeting.
//
// A meeting has two phases: 'voting' (until everyone alive voted, or MEETING_MS is up), then
// 'reveal' (the frozen vote table stays MEETING_REVEAL_MS on every phone), then closeMeeting.

import { eject, getAlivePlayerIds, getGameState, isAlive, pauseGame, resumeGame } from './game.js';
import { elapsedMs } from './clock.js';

// Game time before the first meeting can be called.
// TODO: 5 s for testing, the real rule is 3 minutes (180). Set MEETING_FIRST_WAIT_SECONDS to change it.
export const MEETING_FIRST_WAIT_MS = (Number(process.env.MEETING_FIRST_WAIT_SECONDS) || 5) * 1000;
// Game time to wait after a meeting before the next one. Set MEETING_WAIT_SECONDS to change it.
export const MEETING_WAIT_MS = (Number(process.env.MEETING_WAIT_SECONDS) || 180) * 1000;
// How long the voting lasts at most. Set MEETING_SECONDS to change it (e.g. 20 while testing).
export const MEETING_MS = (Number(process.env.MEETING_SECONDS) || 180) * 1000;
// How long the final vote table stays before the result. Set MEETING_REVEAL_SECONDS to change it.
export const MEETING_REVEAL_MS = (Number(process.env.MEETING_REVEAL_SECONDS) || 10) * 1000;

export const SKIP = 'skip';

// The meeting in progress: { callerId, phase: 'voting' | 'reveal', endsAt (clock time, ms),
// votes: Map voterId -> targetId | SKIP }, or null.
let meeting = null;
let called = new Set(); // playerIds who used their one meeting of this game
let nextAllowedAt = MEETING_FIRST_WAIT_MS; // game time (ms) from which a meeting can be called

// A new game (or back to the lobby): nobody has called anything yet.
export function resetMeeting() {
  meeting = null;
  called = new Set();
  nextAllowedAt = MEETING_FIRST_WAIT_MS;
}

// The meeting in progress ({ callerId, phase, endsAt }), or null.
export function getMeeting() {
  if (!meeting) return null;
  const { callerId, phase, endsAt } = meeting;
  return { callerId, phase, endsAt };
}

export function meetingLeftMs(now = Date.now()) {
  return meeting ? Math.max(0, meeting.endsAt - now) : 0;
}

// The current phase's time is up (voting: go to the reveal; reveal: close the meeting).
export function isPhaseOver(now = Date.now()) {
  return meeting !== null && now >= meeting.endsAt;
}

// What this player's emergency button shows: { inMs, used }. inMs = game time before a meeting
// can be called (0 = now); used = they already called theirs.
export function meetingButtonFor(playerId, now = Date.now()) {
  return { inMs: Math.max(0, nextAllowedAt - elapsedMs(now)), used: called.has(playerId) };
}

// A player pressed the emergency button. Returns { ok: true } (the meeting started and the game
// is paused) or { ok: false, error }.
export function callMeeting(playerId, now = Date.now()) {
  if (getGameState() === 'over') return { ok: false, error: 'The game is over' };
  if (getGameState() !== 'playing') return { ok: false, error: 'No game in progress' };
  if (!isAlive(playerId)) return { ok: false, error: "You can't do that: you're not alive in this game" };
  if (meeting) return { ok: false, error: 'A meeting is already in progress' };
  const { inMs, used } = meetingButtonFor(playerId, now);
  if (used) return { ok: false, error: 'You already called your emergency meeting' };
  if (inMs > 0) return { ok: false, error: `Emergency meetings open in ${Math.ceil(inMs / 1000)}s` };

  called.add(playerId);
  meeting = { callerId: playerId, phase: 'voting', endsAt: now + MEETING_MS, votes: new Map() };
  pauseGame(now);
  return { ok: true };
}

// J3: a living player votes for a living player (not themself) or SKIP. Votes are final.
// Returns { ok: true } or { ok: false, error }.
export function castVote(voterId, target) {
  if (!meeting) return { ok: false, error: 'No meeting in progress' };
  if (meeting.phase !== 'voting') return { ok: false, error: 'Voting is over' };
  if (!isAlive(voterId)) return { ok: false, error: "You can't vote: you're not alive in this game" };
  if (meeting.votes.has(voterId)) return { ok: false, error: 'You already voted' };
  if (target !== SKIP) {
    if (target === voterId) return { ok: false, error: "You can't vote for yourself" };
    if (!target || !isAlive(target)) return { ok: false, error: 'That player is not alive' };
  }
  meeting.votes.set(voterId, target);
  return { ok: true };
}

// [{ voterId, target }] (target = playerId or SKIP), in the order the votes came in.
export function getVotes() {
  return meeting ? [...meeting.votes].map(([voterId, target]) => ({ voterId, target })) : [];
}

export function getVoteOf(playerId) {
  return meeting?.votes.get(playerId) ?? null;
}

// Every living player has voted (or skipped).
export function allVoted() {
  return meeting !== null && getAlivePlayerIds().every((id) => meeting.votes.has(id));
}

// Voting is over (everyone voted, or the time is up): the table freezes for MEETING_REVEAL_MS.
// Returns false if there was nothing to end.
export function endVoting(now = Date.now()) {
  if (!meeting || meeting.phase !== 'voting') return false;
  meeting.phase = 'reveal';
  meeting.endsAt = now + MEETING_REVEAL_MS;
  return true;
}

// Who is ejected: the one player with strictly the most votes, and more votes than SKIP.
// A tie, a skip majority or no votes at all ejects nobody. Returns a playerId or null.
export function tally() {
  if (!meeting) return null;
  const counts = new Map();
  for (const target of meeting.votes.values()) counts.set(target, (counts.get(target) ?? 0) + 1);
  const skips = counts.get(SKIP) ?? 0;
  counts.delete(SKIP);
  let best = null;
  let bestCount = 0;
  let tie = false;
  for (const [target, count] of counts) {
    if (count > bestCount) {
      best = target;
      bestCount = count;
      tie = false;
    } else if (count === bestCount) {
      tie = true;
    }
  }
  if (!best || tie || bestCount <= skips) return null;
  return best;
}

// The meeting is over: the most-voted player is ejected (dead, missions handed on), the game goes
// on, and the next meeting has to wait MEETING_WAIT_MS. Returns { ejectedId, added } (ejectedId
// null if nobody), or null if there was no meeting.
export function closeMeeting(now = Date.now()) {
  if (!meeting) return null;
  const ejectedId = tally();
  const added = ejectedId ? (eject(ejectedId).added ?? []) : [];
  meeting = null;
  resumeGame(now);
  nextAllowedAt = elapsedMs(now) + MEETING_WAIT_MS;
  return { ejectedId, added };
}

// G2: what goes in the save file. endsAt is a clock time, so a meeting keeps running through a restart.
export function exportMeeting() {
  return {
    meeting: meeting && { ...meeting, votes: Object.fromEntries(meeting.votes) },
    called: [...called],
    nextAllowedAt,
  };
}

export function importMeeting(data) {
  const saved = data?.meeting;
  meeting = saved
    ? { ...saved, phase: saved.phase ?? 'voting', votes: new Map(Object.entries(saved.votes ?? {})) }
    : null;
  called = new Set(data?.called ?? []);
  nextAllowedAt = data?.nextAllowedAt ?? MEETING_FIRST_WAIT_MS;
}

// G3: a recovery gave this player a new playerId; their used-up button and their vote follow them.
export function changeMeetingPlayerId(oldId, newId) {
  if (called.delete(oldId)) called.add(newId);
  if (!meeting) return;
  if (meeting.callerId === oldId) meeting.callerId = newId;
  const votes = new Map();
  for (const [voter, target] of meeting.votes) {
    votes.set(voter === oldId ? newId : voter, target === oldId ? newId : target);
  }
  meeting.votes = votes;
}
