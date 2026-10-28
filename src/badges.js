// The badge pool: numbered badges made in advance and saved to a file,
// so they can be printed before the game and stay valid after a server restart.
// File: data/badges.json (override with BADGES_FILE). Count: BADGE_COUNT (default 10),
// only used the first time, when the file is created.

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

// The lowest-numbered badge not in `usedNumbers` (a Set), or null if all are taken.
export function nextFreeBadge(usedNumbers) {
  return getBadges().find((b) => !usedNumbers.has(b.number)) ?? null;
}
