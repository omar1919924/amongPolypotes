// Saves the game to a file so a server restart doesn't lose it (players, roles, deaths…).
// File: data/game.json (override with GAME_FILE). Delete it to start over from an empty lobby.
// File reading/writing only: what goes in the save is decided by players.js and game.js.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_FILE = fileURLToPath(new URL('../data/game.json', import.meta.url));
export const SAVE_FILE = process.env.GAME_FILE || DEFAULT_FILE;

// The saved data, or null if there is no save (or it can't be read).
export function loadSave() {
  if (!fs.existsSync(SAVE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
  } catch (err) {
    console.warn(`Could not read ${SAVE_FILE} (${err.message}), starting fresh`);
    return null;
  }
}

// Write to a temp file first, then swap it in: a crash mid-write can't leave a broken save.
export function writeSave(data) {
  fs.mkdirSync(path.dirname(SAVE_FILE), { recursive: true });
  const tmp = `${SAVE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, SAVE_FILE);
}
