// K9: banned browsers. The host bans a player from the lobby; that browser (its deviceKey, see
// checkDevice in src/players.js) can't join again until the host unbans it, also after End game,
// New game or a server restart. No sockets here, so it can be tested with plain node.
//
// File: data/bans.json (override with BANS_FILE): [{ id, deviceKey, playerId, name, at }].
// Limit: the key lives in the browser, so another browser or a private window gets around a ban. The
// real lock is that the host doesn't hand that person a badge (no badge = spectator).
// deviceKey and playerId never leave the server: the host page only gets { id, name, at }.

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DEFAULT_FILE = fileURLToPath(new URL('../data/bans.json', import.meta.url));
const FILE = process.env.BANS_FILE || DEFAULT_FILE;
export const MAX_BANS = 500;

let bans = null; // loaded on first use

function load() {
  if (bans) return bans;
  bans = [];
  if (!fs.existsSync(FILE)) return bans;
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    bans = cleanList(saved) ?? [];
  } catch (err) {
    console.warn(`Could not read ${FILE} (${err.message}), starting with no bans`);
  }
  return bans;
}

function write() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(bans, null, 2));
  fs.renameSync(tmp, FILE);
}

const keyOk = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

// A list read from the file or a backup, kept only if every entry makes sense. Returns the clean list or null.
function cleanList(list) {
  if (!Array.isArray(list) || list.length > MAX_BANS) return null;
  const clean = [];
  for (const b of list) {
    if (!b || !keyOk(b.id) || !(keyOk(b.deviceKey) || keyOk(b.playerId))) return null;
    clean.push({
      id: b.id,
      deviceKey: keyOk(b.deviceKey) ? b.deviceKey : null,
      playerId: keyOk(b.playerId) ? b.playerId : null,
      name: String(b.name ?? '').slice(0, 20),
      at: Number(b.at) || 0,
    });
  }
  return clean;
}

// Bans this browser (and this playerId, for players saved before they had a deviceKey).
// Returns { ok: true, id } or { ok: false, error }.
export function ban({ deviceKey, playerId, name }, now = Date.now()) {
  load();
  if (!keyOk(deviceKey) && !keyOk(playerId)) return { ok: false, error: 'Nothing to ban this player by' };
  if (bans.length >= MAX_BANS) return { ok: false, error: 'Too many bans: unban someone first' };
  const id = randomBytes(6).toString('hex');
  bans.push({ id, deviceKey: keyOk(deviceKey) ? deviceKey : null, playerId: keyOk(playerId) ? playerId : null, name, at: now });
  write();
  return { ok: true, id };
}

// Returns { ok: true, name } or { ok: false, error }.
export function unban(id) {
  load();
  const i = bans.findIndex((b) => b.id === id);
  if (i === -1) return { ok: false, error: 'This ban no longer exists' };
  const [removed] = bans.splice(i, 1);
  write();
  return { ok: true, name: removed.name };
}

// Is this browser (or playerId) banned?
export function isBanned({ deviceKey, playerId }) {
  return load().some((b) => (deviceKey && b.deviceKey === deviceKey) || (playerId && b.playerId === playerId));
}

// What the host page shows: [{ id, name, at }], newest first.
export function listBans() {
  return [...load()].sort((a, b) => b.at - a.at).map(({ id, name, at }) => ({ id, name, at }));
}

// K4: bans go in the backup file.
export function exportBans() {
  return load().map((b) => ({ ...b }));
}

// K4: checks a backup's bans (missing = none, for backups made before K9). Returns the clean list or null.
export function validateBans(list) {
  return list === undefined ? [] : cleanList(list);
}

export function setBans(list) {
  bans = list.map((b) => ({ ...b }));
  write();
}
