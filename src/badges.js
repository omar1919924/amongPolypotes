// The badge pool: numbered badges made in advance and saved to a file,
// so they can be printed before the game and stay valid after a server restart.
// File: data/badges.json (override with BADGES_FILE). Count: BADGE_COUNT (default 10),
// only used the first time, when the file is created.
// K3: the host adds badges (addBadges: old tokens stay, printed badges keep working) or replaces
// them all (replaceAllBadges: new tokens, every printed badge stops working) from the host page.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newToken } from './tokens.js';

const DEFAULT_FILE = fileURLToPath(new URL('../data/badges.json', import.meta.url));
const FILE = process.env.BADGES_FILE || DEFAULT_FILE;

let badges = null; // [{ number, token }, ...]

// Reads the badge file, or creates it if it doesn't exist yet.
// Returns { badges, created, file }.
export function loadBadges(count = Number(process.env.BADGE_COUNT) || 10) {
  if (fs.existsSync(FILE)) {
    badges = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { badges, created: false, file: FILE };
  }

  const taken = new Set();
  badges = [];
  for (let number = 1; number <= count; number++) {
    const token = newToken((t) => taken.has(t));
    taken.add(token);
    badges.push({ number, token });
  }
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(badges, null, 2));
  return { badges, created: true, file: FILE };
}

export function getBadges() {
  if (!badges) loadBadges();
  return badges;
}

export const MAX_BADGES = 200;

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(badges, null, 2));
}

// K3: adds `count` badges numbered after the last one. Existing badges (and their printed QR codes)
// are not touched. Returns { ok: true, added, total } or { ok: false, error }.
export function addBadges(count) {
  const room = MAX_BADGES - getBadges().length;
  if (!Number.isInteger(count) || count < 1) return { ok: false, error: 'Enter how many badges to add (a whole number, at least 1)' };
  if (count > room) return { ok: false, error: `At most ${MAX_BADGES} badges (you can still add ${Math.max(0, room)})` };
  const taken = new Set(getBadges().map((b) => b.token));
  let number = getBadges().reduce((max, b) => Math.max(max, b.number), 0);
  for (let i = 0; i < count; i++) {
    const token = newToken((t) => taken.has(t));
    taken.add(token);
    badges.push({ number: ++number, token });
  }
  save();
  return { ok: true, added: count, total: badges.length };
}

// K3: throws every badge away and makes `count` new ones (numbers from 1). Printed badges stop working:
// the caller must also clear what players hold. Returns { ok: true, total } or { ok: false, error }.
export function replaceAllBadges(count) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BADGES) {
    return { ok: false, error: `Enter a number of badges between 1 and ${MAX_BADGES}` };
  }
  const taken = new Set();
  const fresh = [];
  for (let number = 1; number <= count; number++) {
    const token = newToken((t) => taken.has(t));
    taken.add(token);
    fresh.push({ number, token });
  }
  badges = fresh;
  save();
  return { ok: true, total: badges.length };
}

// K4: put back a saved list (already checked by the caller).
export function setBadges(list) {
  badges = list.map(({ number, token }) => ({ number, token }));
  save();
}

// The badge with this token (what its QR code contains), or null if it's not one of ours.
export function findBadgeByToken(token) {
  return getBadges().find((b) => b.token === token) ?? null;
}
