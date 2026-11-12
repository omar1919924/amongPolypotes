// J1: "Time left: 14:59", shown to everyone during a game (player page, death screen, host page).
// The server sends how many ms are left; we count down from that locally (like cooldown.js),
// so it doesn't matter if the phone's clock is wrong. Fills every .game-clock element.

let timer = null;
let endsAt = 0; // local time the countdown reaches 0, while running
let frozenMs = 0; // what to show while the clock is stopped
let isRunning = false;

// clock: { leftMs, running }.
export function showGameClock({ leftMs, running }) {
  isRunning = running;
  endsAt = Date.now() + leftMs;
  frozenMs = leftMs;
  clearInterval(timer);
  timer = running ? setInterval(render, 250) : null;
  render();
}

export function hideGameClock() {
  clearInterval(timer);
  timer = null;
  for (const el of document.querySelectorAll('.game-clock')) el.hidden = true;
}

function render() {
  const left = Math.max(0, isRunning ? endsAt - Date.now() : frozenMs);
  const seconds = Math.ceil(left / 1000);
  const text = `Time left: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  for (const el of document.querySelectorAll('.game-clock')) {
    el.textContent = isRunning ? text : `${text} (paused)`;
    el.dataset.low = seconds <= 60 ? 'yes' : 'no'; // last minute in red
    el.hidden = false;
  }
  if (left <= 0) {
    clearInterval(timer);
    timer = null;
  }
}
