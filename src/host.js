// Host code: only someone who knows it can start the game or change anything.
// Set HOST_CODE to choose it; otherwise a random 6-digit code is made at startup.
// K5: the page can now print the badges and reset everything, so guessing the code is slowed down:
// 5 wrong codes from one address lock host actions from that address for 60 s (even the right code).

import { randomInt } from 'node:crypto';

const hostCode = (process.env.HOST_CODE || String(randomInt(100000, 1000000))).trim();

export const MAX_WRONG_CODES = 5;
export const LOCK_MS = 60 * 1000;

const attempts = new Map(); // address -> { wrong, lockedUntil }

export function getHostCode() {
  return hostCode;
}

// Who is asking: the address the connection came from. Behind a proxy such as ngrok the real address is
// the LAST entry of x-forwarded-for (the proxy adds it; the first entries can be made up by the client).
export function addressOf(socket) {
  const forwarded = socket?.handshake?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',').pop().trim();
  return socket?.handshake?.address || 'unknown';
}

// Is this the host code, and is this address allowed to try? Returns { ok: true } or { ok: false, error }.
// 'now' can be passed in for tests.
export function checkHostCode(socket, code, now = Date.now()) {
  const who = addressOf(socket);
  const entry = attempts.get(who) ?? { wrong: 0, lockedUntil: 0 };
  if (entry.lockedUntil > now) {
    return { ok: false, error: `Too many wrong codes. Wait ${Math.ceil((entry.lockedUntil - now) / 1000)}s.` };
  }
  if (typeof code === 'string' && code.trim() === hostCode) {
    attempts.delete(who);
    return { ok: true };
  }
  entry.wrong += 1;
  if (entry.wrong >= MAX_WRONG_CODES) {
    entry.wrong = 0;
    entry.lockedUntil = now + LOCK_MS;
  }
  attempts.set(who, entry);
  return { ok: false, error: 'Wrong host code' };
}

// For tests: forget every attempt.
export function resetHostAttempts() {
  attempts.clear();
}
