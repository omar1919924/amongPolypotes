// K4: the backup "kit": everything printed or chosen that can't be made again by restarting the server
// (badge codes, mission codes + rooms, game settings, K9: bans). The host downloads it from the host page and can
// load it back on a fresh server (or after data/ was lost), so printed badges and codes stay valid.
// No sockets here. A kit holds the secret tokens: only give it to someone who typed the host code.

import { getBadges, MAX_BADGES, setBadges } from './badges.js';
import { getMissionCodes, setMissionCodes } from './missionCodes.js';
import { findMission } from './missionCatalog.js';
import { checkSettings, exportSettings, updateSettings } from './settings.js';
import { MAX_LOCATION_LENGTH } from './missionCodes.js';
import { exportBans, setBans, validateBans } from './bans.js';

const KIT_APP = 'amongPolypotes';
const KIT_VERSION = 1;
const TOKEN = /^[0-9a-f]{12}$/; // what newToken() makes

export function exportKit() {
  return {
    app: KIT_APP,
    version: KIT_VERSION,
    createdAt: new Date().toISOString(),
    badges: getBadges().map(({ number, token }) => ({ number, token })),
    missions: getMissionCodes().map(({ id, token, location }) => ({ id, token, location })),
    settings: exportSettings(),
    bans: exportBans(),
  };
}

// Checks a kit (parsed from a file the host picked) and returns { ok: true, clean } or { ok: false, error }.
// Nothing is applied here. Missions that no longer exist are dropped; missions missing from the kit get
// a new code when applied.
export function validateKit(kit) {
  if (!kit || typeof kit !== 'object' || Array.isArray(kit)) return { ok: false, error: 'This is not a backup file' };
  if (kit.app !== KIT_APP) return { ok: false, error: 'This file is not an amongPolypotes backup' };
  if (kit.version !== KIT_VERSION) return { ok: false, error: `Unsupported backup version: ${kit.version}` };

  if (!Array.isArray(kit.badges) || kit.badges.length < 1 || kit.badges.length > MAX_BADGES) {
    return { ok: false, error: `The backup must hold between 1 and ${MAX_BADGES} badges` };
  }
  const tokens = new Set();
  const numbers = new Set();
  const badges = [];
  for (const b of kit.badges) {
    if (!b || !Number.isInteger(b.number) || b.number < 1 || b.number > 100000) return { ok: false, error: 'A badge in the backup has a wrong number' };
    if (typeof b.token !== 'string' || !TOKEN.test(b.token)) return { ok: false, error: `Badge #${b.number} has a wrong code` };
    if (numbers.has(b.number)) return { ok: false, error: `Badge #${b.number} appears twice` };
    if (tokens.has(b.token)) return { ok: false, error: `Two badges have the same code (#${b.number})` };
    numbers.add(b.number);
    tokens.add(b.token);
    badges.push({ number: b.number, token: b.token });
  }

  if (!Array.isArray(kit.missions)) return { ok: false, error: 'The backup has no mission codes' };
  const missionIds = new Set();
  const missions = [];
  for (const m of kit.missions) {
    if (!m || typeof m.id !== 'string') return { ok: false, error: 'A mission in the backup is broken' };
    if (!findMission(m.id)) continue; // a mission this version doesn't have: skipped
    if (typeof m.token !== 'string' || !TOKEN.test(m.token)) return { ok: false, error: `Mission ${m.id} has a wrong code` };
    if (missionIds.has(m.id)) return { ok: false, error: `Mission ${m.id} appears twice` };
    if (tokens.has(m.token)) return { ok: false, error: `Mission ${m.id} has a code that is already used` };
    const location = typeof m.location === 'string' ? m.location.replace(/\s+/g, ' ').trim() : '';
    if (location.length > MAX_LOCATION_LENGTH) return { ok: false, error: `The room of ${m.id} is too long` };
    missionIds.add(m.id);
    tokens.add(m.token);
    missions.push({ id: m.id, token: m.token, location });
  }

  const settings = checkSettings(kit.settings ?? {});
  if (!settings.ok) return { ok: false, error: `Backup settings: ${settings.error}` };

  const bans = validateBans(kit.bans); // K9 (a backup made before K9 has none)
  if (!bans) return { ok: false, error: 'The bans in the backup are broken' };

  return { ok: true, clean: { badges, missions, settings: kit.settings ?? {}, bans } };
}

// Puts a validated kit in place (badges, mission codes, settings, bans). The caller then clears what players
// hold (their badge may not exist any more) and tells every page.
export function applyKit(clean) {
  setBadges(clean.badges);
  setMissionCodes(clean.missions);
  updateSettings(clean.settings);
  setBans(clean.bans);
  return { badges: clean.badges.length, missions: clean.missions.length, bans: clean.bans.length };
}
