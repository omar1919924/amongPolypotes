// Mission QR codes: one secret token per mission, printed on the mission's QR code, plus where that
// QR code is stuck (location). Saved to a file so printed codes stay valid after a restart, like
// the badges (src/badges.js).
// File: data/missions.json (override with MISSIONS_FILE) = [{ id, token, location }, ...].
// A mission added later gets a new token; existing tokens are never changed.
// Locations are "BLOC A" by default; edit the file by hand for now (an admin tool comes later).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newToken } from './tokens.js';
import { getMissionCatalog } from './missionCatalog.js';

export const DEFAULT_LOCATION = 'BLOC A';

const DEFAULT_FILE = fileURLToPath(new URL('../data/missions.json', import.meta.url));
const FILE = process.env.MISSIONS_FILE || DEFAULT_FILE;

let codes = null; // [{ id, token, location }, ...]

// Reads the file, adds a code for every mission that doesn't have one yet, and saves it if
// something was added. Returns { codes, added, file } (added = number of new codes).
export function loadMissionCodes() {
  codes = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
  const taken = new Set(codes.map((c) => c.token));
  let added = 0;
  for (const { id } of getMissionCatalog()) {
    if (codes.some((c) => c.id === id)) continue;
    const token = newToken((t) => taken.has(t));
    taken.add(token);
    codes.push({ id, token, location: DEFAULT_LOCATION });
    added++;
  }
  if (added) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(codes, null, 2));
  }
  return { codes, added, file: FILE };
}

function getCodes() {
  if (!codes) loadMissionCodes();
  return codes;
}

// The mission id whose QR code contains this token, or null.
export function findMissionByToken(token) {
  return getCodes().find((c) => c.token === token)?.id ?? null;
}

// Where the mission's QR code is.
export function getLocation(id) {
  return getCodes().find((c) => c.id === id)?.location || DEFAULT_LOCATION;
}
