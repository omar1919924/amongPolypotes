// K7: the host paused the game. A full-screen "Game paused" layer on every phone (alive, dead or
// spectating), above a mission and the death screen, below the game-over screen. The clock on it
// (a .game-clock, filled by gameClock.js) says "(paused)".

const layer = document.getElementById('paused');

export function showPaused(paused) {
  layer.hidden = !paused;
}
