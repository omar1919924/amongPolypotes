// Host code: only someone who knows it can start the game.
// Set HOST_CODE to choose it; otherwise a random 6-digit code is made at startup.

import { randomInt } from 'node:crypto';

const hostCode = (process.env.HOST_CODE || String(randomInt(100000, 1000000))).trim();

export function getHostCode() {
  return hostCode;
}

export function isValidHostCode(code) {
  return typeof code === 'string' && code.trim() === hostCode;
}
