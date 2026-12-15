// K2: the game's timings, changeable from the host page (no terminal needed). No sockets here.
// Defaults come from the old env vars (GAME_SECONDS, KILL_COOLDOWN_SECONDS, MEETING_*), so existing
// setups behave the same; what the host saves is written to data/settings.json (SETTINGS_FILE to
// override) and wins over the defaults. Every value is a whole number of seconds.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_FILE = fileURLToPath(new URL('../data/settings.json', import.meta.url));
const FILE = process.env.SETTINGS_FILE || DEFAULT_FILE;

// An unset or empty variable (or not a number, or negative) keeps the default; 0 is allowed (e.g.
// MEETING_FIRST_WAIT_SECONDS=0). The value is then kept inside the field's min/max (see defaults).
const fromEnv = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
};

// key → what the host page shows (label, unit hint) and the allowed range.
// TODO: meetingFirstWaitSeconds defaults to 5 for testing; the real rule is 180.
export const FIELDS = [
  { key: 'gameSeconds', label: 'Game length (seconds)', min: 30, max: 7200, def: fromEnv('GAME_SECONDS', 15 * 60) },
  { key: 'killCooldownSeconds', label: 'Kill cooldown (seconds)', min: 1, max: 600, def: fromEnv('KILL_COOLDOWN_SECONDS', 30) },
  { key: 'meetingFirstWaitSeconds', label: 'First meeting opens after (seconds of game)', min: 0, max: 3600, def: fromEnv('MEETING_FIRST_WAIT_SECONDS', 5) },
  { key: 'meetingWaitSeconds', label: 'Wait between meetings (seconds of game)', min: 0, max: 3600, def: fromEnv('MEETING_WAIT_SECONDS', 180) },
  { key: 'meetingSeconds', label: 'Voting time (seconds)', min: 5, max: 1800, def: fromEnv('MEETING_SECONDS', 180) },
  { key: 'meetingRevealSeconds', label: 'Vote table stays (seconds)', min: 1, max: 120, def: fromEnv('MEETING_REVEAL_SECONDS', 10) },
];

let current = null; // { key: seconds }

// The env var / built-in values, kept inside each field's range (e.g. GAME_SECONDS=0 gives the 30 s minimum).
const defaults = () => Object.fromEntries(FIELDS.map((f) => [f.key, Math.min(f.max, Math.max(f.min, f.def))]));

// Why this value isn't allowed for this field, or null if it is.
function problem(field, value) {
  if (typeof value !== 'number' || !Number.isInteger(value)) return `${field.label}: enter a whole number`;
  if (value < field.min || value > field.max) return `${field.label}: between ${field.min} and ${field.max}`;
  return null;
}

// Reads the file once (a missing or broken file means the defaults). Unknown or invalid saved values are ignored.
export function loadSettings() {
  current = defaults();
  if (!fs.existsSync(FILE)) return current;
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const field of FIELDS) {
      if (!problem(field, saved?.[field.key])) current[field.key] = saved[field.key];
    }
  } catch (err) {
    console.warn(`Could not read ${FILE} (${err.message}), using the default settings`);
  }
  return current;
}

// { key: seconds } (a copy).
export function getSettings() {
  if (!current) loadSettings();
  return { ...current };
}

// What the host page needs to draw the form: [{ key, label, min, max, value }].
export function settingsView() {
  const values = getSettings();
  return FIELDS.map(({ key, label, min, max }) => ({ key, label, min, max, value: values[key] }));
}

// Checks a patch ({ key: seconds }) without applying it. Returns { ok: true, next } (the full settings
// the patch would give) or { ok: false, error }.
export function checkSettings(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, error: 'Nothing to change' };
  const next = getSettings();
  for (const [key, value] of Object.entries(patch)) {
    const field = FIELDS.find((f) => f.key === key);
    if (!field) return { ok: false, error: `Unknown setting: ${key}` };
    const error = problem(field, value);
    if (error) return { ok: false, error };
    next[key] = value;
  }
  return { ok: true, next };
}

// Validates everything first, then applies and saves: all or nothing. patch = { key: seconds }.
// Returns { ok: true, settings } or { ok: false, error }.
export function updateSettings(patch) {
  const checked = checkSettings(patch);
  if (!checked.ok) return checked;
  current = checked.next;
  write();
  return { ok: true, settings: getSettings() };
}

// K4: the same values as one validated object (used by the backup kit).
export function exportSettings() {
  return getSettings();
}

function write() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(current, null, 2));
  fs.renameSync(tmp, FILE);
}

// Live values, in ms, read every time they are needed (the host may change them between games).
export const gameMs = () => getSettings().gameSeconds * 1000;
export const killCooldownMs = () => getSettings().killCooldownSeconds * 1000;
export const meetingFirstWaitMs = () => getSettings().meetingFirstWaitSeconds * 1000;
export const meetingWaitMs = () => getSettings().meetingWaitSeconds * 1000;
export const meetingMs = () => getSettings().meetingSeconds * 1000;
export const meetingRevealMs = () => getSettings().meetingRevealSeconds * 1000;
