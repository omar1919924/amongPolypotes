// Mission QR codes: one secret token per mission, printed on the mission's QR code, plus where that
// QR code is stuck (location). Saved to a file so printed codes stay valid after a restart, like
// the badges (src/badges.js).
// File: data/missions.json (override with MISSIONS_FILE) = [{ id, token, location }, ...].
// A mission added later gets a new token; existing tokens are never changed.
// Locations are "BLOC A" by default; the host changes them from the host page (I8, `setLocation`).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newToken } from './tokens.js';
import { findMission, getMissionCatalog } from './missionCatalog.js';

export const DEFAULT_LOCATION = 'BLOC A';

const DEFAULT_FILE = fileURLToPath(new URL('../data/missions.json', import.meta.url));
const FILE = process.env.MISSIONS_FILE || DEFAULT_FILE;

let codes = null; // [{ id, token, location }, ...]

// Reads the file, adds a code for every mission that doesn't have one yet, and saves it if
// something was added. Returns { codes, added, file } (added = number of new codes).
export function loadMissionCodes() {
  codes = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
  return loadMissionCodesFill();
}

// Adds a code for every mission in `codes` that has none, and saves when something was added.
function loadMissionCodesFill() {
  const taken = new Set(codes.map((c) => c.token));
  let added = 0;
  for (const { id } of getMissionCatalog()) {
    if (codes.some((c) => c.id === id)) continue;
    const token = newToken((t) => taken.has(t));
    taken.add(token);
    codes.push({ id, token, location: DEFAULT_LOCATION });
    added++;
  }
  if (added) writeCodes();
  return { codes, added, file: FILE };
}

function writeCodes() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(codes, null, 2));
}

function getCodes() {
  if (!codes) loadMissionCodes();
  return codes;
}

// K3: every mission code { id, token, location } (copies), for the printable sheet and the backup kit.
export function getMissionCodes() {
  return getCodes().map((c) => ({ ...c }));
}

// K4: put back saved codes (already checked by the caller); missions missing from the list get new codes.
export function setMissionCodes(list) {
  codes = list.map(({ id, token, location }) => ({ id, token, location: location || DEFAULT_LOCATION }));
  loadMissionCodesFill();
  writeCodes();
}

// The mission id whose QR code contains this token, or null.
export function findMissionByToken(token) {
  return getCodes().find((c) => c.token === token)?.id ?? null;
}

// Where the mission's QR code is.
export function getLocation(id) {
  return getCodes().find((c) => c.id === id)?.location || DEFAULT_LOCATION;
}

// I8: the host changes where a mission's QR code is stuck ("Salle E101"). The token never changes,
// so printed codes stay valid. Returns { ok: true, location } (the cleaned text) or { ok: false, error }.
export const MAX_LOCATION_LENGTH = 40;

export function setLocation(id, text) {
  const code = typeof id === 'string' && findMission(id) ? getCodes().find((c) => c.id === id) : null;
  if (!code) return { ok: false, error: 'Unknown mission' };
  if (typeof text !== 'string') return { ok: false, error: 'Location must be text' };
  // One line, no control characters.
  const location = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!location) return { ok: false, error: "The location can't be empty" };
  if (location.length > MAX_LOCATION_LENGTH) {
    return { ok: false, error: `The location is too long (max ${MAX_LOCATION_LENGTH} characters)` };
  }
  code.location = location;
  writeCodes();
  return { ok: true, location };
}
