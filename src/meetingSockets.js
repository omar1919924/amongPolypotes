// J2/J3: socket side of the emergency meetings (rules in src/meeting.js).
// Pages only ever see names and badge numbers, never playerIds.

import { getPlayer, getPlayers } from './players.js';
import { checkGameOver, cooldownLeftMs, getAlivePlayerIds, getGameState, getImposterId, isAlive } from './game.js';
import {
  allVoted,
  callMeeting,
  castVote,
  closeMeeting,
  endVoting,
  getMeeting,
  getVoteOf,
  getVotes,
  isPhaseOver,
  meetingButtonFor,
  meetingLeftMs,
  SKIP,
} from './meeting.js';
import { announceDeath, broadcastHostView, endGame, playerRoom, replier, saveGame, sendGameClock } from './emit.js';

export function registerMeetingHandlers(io, socket) {
  socket.on('call_meeting', (data, reply) => handleCallMeeting(io, socket, reply));
  socket.on('cast_vote', (data, reply) => handleCastVote(io, socket, data, reply));
}

const badgeOf = (playerId) => getPlayer(playerId)?.badgeNumber ?? null;
const publicPlayer = (playerId) => {
  const p = getPlayer(playerId);
  return { name: p?.name ?? '?', badgeNumber: p?.badgeNumber ?? null };
};

// Who voted for whom: [{ voter: { name, badgeNumber }, target: badgeNumber | 'skip' }].
function publicVotes() {
  return getVotes().map(({ voterId, target }) => ({
    voter: publicPlayer(voterId),
    target: target === SKIP ? SKIP : badgeOf(target),
  }));
}

// What every page gets while a meeting is on:
// { callerName, phase, leftMs, players: [{ name, badgeNumber }] (alive, by badge), votes, voted, total }.
function meetingInfo() {
  const meeting = getMeeting();
  const alive = getAlivePlayerIds();
  const votes = publicVotes();
  return {
    callerName: getPlayer(meeting.callerId)?.name ?? '?',
    phase: meeting.phase,
    leftMs: meetingLeftMs(),
    players: alive.map(publicPlayer).sort((a, b) => a.badgeNumber - b.badgeNumber),
    votes,
    voted: votes.length,
    total: alive.length,
  };
}

// This player's emergency button: { inMs, used }. `target` is a socket or a player room.
function sendMeetingButton(target, playerId) {
  target.emit('meeting_button', meetingButtonFor(playerId));
}

// Everyone alive in the game gets their own button (on start, after a meeting).
export function sendMeetingButtons(io) {
  for (const player of getPlayers()) {
    if (isAlive(player.playerId)) sendMeetingButton(io.to(playerRoom(player.playerId)), player.playerId);
  }
}

// On connect during a game: this player's button, and the meeting if one is on (with their own
// vote, so a reload doesn't offer to vote again).
export function sendMeetingState(socket, playerId) {
  if (getGameState() !== 'playing') return;
  if (playerId && isAlive(playerId)) sendMeetingButton(socket, playerId);
  const meeting = getMeeting();
  if (!meeting) return;
  if (meeting.phase === 'reveal') return socket.emit('meeting_reveal', meetingInfo());
  const mine = playerId ? getVoteOf(playerId) : null;
  socket.emit('meeting_started', { ...meetingInfo(), yourVote: mine === SKIP ? SKIP : mine && badgeOf(mine) });
}

// A player pressed the emergency button.
function handleCallMeeting(io, socket, reply) {
  const respond = replier(reply);
  const playerId = socket.data.playerId;
  const result = callMeeting(playerId);
  if (!result.ok) {
    console.log(`meeting refused (${result.error}) for [${playerId}]`);
    return respond(result);
  }
  console.log(`EMERGENCY MEETING called by ${getPlayer(playerId)?.name} [${playerId}]`);
  saveGame();
  respond({ ok: true });
  io.emit('meeting_started', meetingInfo());
  sendGameClock(io); // stopped
  broadcastHostView(io);
}

// J3: a living player voted. data = { target: badgeNumber | 'skip' }.
function handleCastVote(io, socket, data, reply) {
  const respond = replier(reply);
  const voterId = socket.data.playerId;
  let target = SKIP;
  if (data?.target !== SKIP) {
    target = getAlivePlayerIds().find((id) => badgeOf(id) === Number(data?.target)) ?? null;
  }
  const result = castVote(voterId, target);
  if (!result.ok) {
    console.log(`vote refused (${result.error}) for [${voterId}]`);
    return respond(result);
  }
  console.log(`VOTE: ${getPlayer(voterId)?.name} -> ${target === SKIP ? 'skip' : getPlayer(target)?.name}`);
  saveGame();
  respond({ ok: true });
  io.emit('meeting_votes', meetingInfo());
  if (allVoted()) revealVotes(io);
  else broadcastHostView(io);
}

// J3: voting is over (everyone voted, or the time is up): the table freezes for a few seconds.
function revealVotes(io) {
  if (!endVoting()) return;
  console.log('Voting over: showing the votes before the result');
  saveGame();
  io.emit('meeting_reveal', meetingInfo());
  broadcastHostView(io);
}

// The reveal is over (called by the ticker): the most-voted player is ejected, the game goes on.
export function finishMeeting(io) {
  const closed = closeMeeting();
  if (!closed) return;
  const { ejectedId, added } = closed;
  const ejected = ejectedId ? getPlayer(ejectedId) : null;
  const wasImposter = ejectedId !== null && ejectedId === getImposterId();
  console.log(
    ejected
      ? `MEETING RESULT: ${ejected.name} ejected (${wasImposter ? 'the imposter' : 'not the imposter'})`
      : 'MEETING RESULT: nobody ejected',
  );
  const over = checkGameOver(); // the imposter voted out, or only one crewmate left
  saveGame();
  io.emit('meeting_ended', {
    ejectedName: ejected?.name ?? null,
    ejectedBadge: ejected?.badgeNumber ?? null,
    wasImposter,
  });
  if (ejectedId) announceDeath(io, ejectedId, added, { ejected: true });
  if (over) {
    endGame(io, over);
  } else {
    sendGameClock(io); // running again
    sendMeetingButtons(io);
    // The kill cooldown was frozen during the meeting: the imposter's countdown starts again.
    const imposterId = getImposterId();
    const cooldown = imposterId && isAlive(imposterId) ? cooldownLeftMs() : 0;
    if (cooldown > 0) io.to(playerRoom(imposterId)).emit('kill_cooldown', { cooldownLeftMs: cooldown });
  }
  broadcastHostView(io);
}

// Called every second by the ticker: voting time up -> reveal; reveal time up -> result.
export function tickMeeting(io) {
  const meeting = getMeeting();
  if (!meeting || !isPhaseOver()) return;
  if (meeting.phase === 'voting') revealVotes(io);
  else finishMeeting(io);
}
