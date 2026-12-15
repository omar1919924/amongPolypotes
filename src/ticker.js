// Once a second: ends an emergency meeting whose time is up (J2) and ends the game when the
// clock runs out (J1). A tick (not a setTimeout armed at Start) so nothing has to be set up
// again after a server restart.

import { checkGameOver, getGameState } from './game.js';
import { broadcastHostView, endGame, saveGame } from './emit.js';
import { tickMeeting } from './meetingSockets.js';

export function startTicker(io) {
  return setInterval(() => {
    // K1: one failing tick is logged; the next one runs as usual.
    try {
      tick(io);
    } catch (err) {
      console.error('Ticker error (the game keeps going):', err);
    }
  }, 1000);
}

function tick(io) {
  if (getGameState() !== 'playing') return;
  tickMeeting(io);
  const over = checkGameOver();
  if (!over) return;
  saveGame();
  endGame(io, over);
  broadcastHostView(io);
}
