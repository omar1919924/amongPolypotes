// Host view during a game: three tabs, "Connected", "Dead" and "Disconnected".
// G3: a disconnected player who scanned their badge on a new phone gets an Accept button.
// K8: while playing, living players get a Kill button and dead ones a Revive button.

import { fillList, setCount } from './hostTabs.js';
import { hideGameClock, showGameClock } from './gameClock.js';

// game: { connected, dead, disconnected, crewmates, missions, clock, meeting, result } — entries { name,
// badgeNumber, recoveryRequested? }, crewmates = { alive, total }, clock = { leftMs, running } (J1),
// meeting = { callerName, phase, voted, total } or null (J4), result = { winner, reason } once over (H2).
// actions = { onAccept, onKill, onRevive }, each called with (player = { name, badgeNumber }).
export function renderHostGame({ connected, dead, disconnected, crewmates, missions, clock, meeting, result }, actions) {
  // J1: the countdown, until the game is over.
  if (result || !clock) hideGameClock();
  else showGameClock(clock);
  // J4: "Meeting in progress (2/4 voted)" while an emergency meeting is on.
  const meetingEl = document.getElementById('meeting-line');
  meetingEl.hidden = !meeting;
  if (meeting) {
    const votes = `${meeting.voted}/${meeting.total} voted`;
    meetingEl.textContent =
      meeting.phase === 'reveal'
        ? `🚨 Meeting: votes are in (${votes}), result coming`
        : `🚨 Meeting in progress (${votes}), called by ${meeting.callerName}`;
  }
  const overEl = document.getElementById('game-over');
  overEl.hidden = !result;
  if (result) {
    const who = result.winner === 'imposter' ? 'The imposter wins' : 'The crewmates win';
    overEl.textContent = `Game over: ${who} (${result.reason})`;
  }
  document.getElementById('crew-count').textContent =
    `Crewmates alive: ${crewmates.alive} / ${crewmates.total}`;
  document.getElementById('mission-count').textContent = `Missions done: ${missions.done} / ${missions.total}`;
  const label = (p) => `#${p.badgeNumber} — ${p.name}`;
  // K8: no Kill / Revive once the game is over.
  const killBtn = (li, p) => !result && li.append(button('Kill', 'kill', () => actions.onKill(p)));
  fillList(
    'list-connected',
    connected,
    (li, p) => {
      li.textContent = label(p);
      killBtn(li, p);
    },
    'Nobody is connected',
  );
  fillList(
    'list-dead',
    dead,
    (li, p) => {
      li.textContent = `☠️ ${label(p)}`;
      if (!result) li.append(button('Revive', 'revive', () => actions.onRevive(p)));
    },
    'Nobody is dead yet',
  );
  fillList(
    'list-disconnected',
    disconnected,
    (li, p) => {
      li.textContent = label(p);
      if (p.recoveryRequested) {
        const note = document.createElement('span');
        note.className = 'request';
        note.textContent = ' scanned their badge on a new phone ';
        li.append(note, button('Accept', 'accept', () => actions.onAccept(p.badgeNumber), { once: true }));
      }
      killBtn(li, p);
    },
    'Nobody is disconnected',
  );
  setCount('count-connected', connected.length);
  setCount('count-dead', dead.length);
  setCount('count-disconnected', disconnected.length);
}

// A small button in a player row. once: disabled after the first press (the list is redrawn anyway).
function button(text, kind, onClick, { once = false } = {}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text;
  btn.className = `row-${kind}`;
  btn.addEventListener('click', () => {
    if (once) btn.disabled = true;
    onClick();
  });
  return btn;
}
