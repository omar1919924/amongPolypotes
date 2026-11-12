// J1: the game clock. The crewmates have GAME_MS to win, otherwise the imposter does.
// No sockets or game state here, so it can be tested with plain node.

// Length of a game. Set GAME_SECONDS to change it (e.g. 60 while testing).
export const GAME_MS = (Number(process.env.GAME_SECONDS) || 15 * 60) * 1000;

let elapsed = 0; // ms counted before the clock last stopped
let runningSince = null; // clock time (ms) it has been running from, or null when stopped

// A new game: back to zero and running.
export function startClock(now = Date.now()) {
  elapsed = 0;
  runningSince = now;
}

// Freezes the clock where it is (game over, or an emergency meeting: J2).
export function stopClock(now = Date.now()) {
  if (runningSince === null) return;
  elapsed += Math.max(0, now - runningSince);
  runningSince = null;
}

// J2: the meeting is over, the clock goes on from where it stopped.
export function resumeClock(now = Date.now()) {
  if (runningSince === null) runningSince = now;
}

export function resetClock() {
  elapsed = 0;
  runningSince = null;
}

// Game time played so far.
export function elapsedMs(now = Date.now()) {
  return elapsed + (runningSince === null ? 0 : Math.max(0, now - runningSince));
}

// Time left before the imposter wins (0 = time is up).
export function leftMs(now = Date.now()) {
  return Math.max(0, GAME_MS - elapsedMs(now));
}

// What the pages need to show the countdown: they count down from leftMs by themselves.
export function clockView(now = Date.now()) {
  return { leftMs: leftMs(now), running: runningSince !== null };
}

// G2: runningSince is a clock time, so the countdown keeps going through a server restart.
export function exportClock() {
  return { elapsed, runningSince };
}

export function importClock(data) {
  elapsed = Number(data?.elapsed) || 0;
  runningSince = data?.runningSince ?? null;
}
