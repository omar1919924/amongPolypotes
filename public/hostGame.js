// Host view during a game: three tabs, "Connected", "Dead" and "Disconnected".
// G3: a disconnected player who scanned their badge on a new phone gets an Accept button.

import { fillList, setCount } from './hostTabs.js';
import { hideGameClock, showGameClock } from './gameClock.js';

// game: { connected, dead, disconnected, crewmates, missions, clock, result } — entries { name, badgeNumber,
// recoveryRequested? }, crewmates = { alive, total }, clock = { leftMs, running } (J1),
// result = { winner, reason } once over (H2).
// onAccept(badgeNumber) is called when the host presses Accept.
export function renderHostGame({ connected, dead, disconnected, crewmates, missions, clock, result }, onAccept) {
  // J1: the countdown, until the game is over.
  if (result || !clock) hideGameClock();
  else showGameClock(clock);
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
  fillList('list-connected', connected, (li, p) => (li.textContent = label(p)), 'Nobody is connected');
  fillList('list-dead', dead, (li, p) => (li.textContent = `☠️ ${label(p)}`), 'Nobody is dead yet');
  fillList(
    'list-disconnected',
    disconnected,
    (li, p) => {
      li.textContent = label(p);
      if (!p.recoveryRequested) return;
      const note = document.createElement('span');
      note.className = 'request';
      note.textContent = ' scanned their badge on a new phone ';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Accept';
      btn.addEventListener('click', () => {
        btn.disabled = true;
        onAccept(p.badgeNumber);
      });
      li.append(note, btn);
    },
    'Nobody is disconnected',
  );
  setCount('count-connected', connected.length);
  setCount('count-dead', dead.length);
  setCount('count-disconnected', disconnected.length);
}
