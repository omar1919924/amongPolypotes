// L2: what the /setup page saves, so nobody needs a terminal: the ngrok token, the optional fixed
// ngrok domain, and the host code. No sockets, no ngrok here (src/tunnel.js opens the tunnel,
// src/setupRoutes.js is the page). File: data/setup.json (SETUP_FILE to override). Without a saved
// value the env vars are used: NGROK_AUTHTOKEN, NGROK_DOMAIN, HOST_CODE.
// The token and the host code are secrets: setupView() is what the page may see, never the values.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_FILE = fileURLToPath(new URL('../data/setup.json', import.meta.url));
const FILE = process.env.SETUP_FILE || DEFAULT_FILE;

const env = (name) => (process.env[name] ?? '').trim();

let saved = null; // { ngrokToken, ngrokDomain, hostCode } as in the file ('' = not set)

const empty = () => ({ ngrokToken: '', ngrokDomain: '', hostCode: '' });

// Reads the file once (missing or broken file = nothing saved).
export function loadSetup() {
  saved = empty();
  if (!fs.existsSync(FILE)) return getSetup();
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const key of Object.keys(saved)) {
      if (typeof data?.[key] === 'string') saved[key] = data[key].trim();
    }
  } catch (err) {
    console.warn(`Could not read ${FILE} (${err.message}), the setup page will ask again`);
  }
  return getSetup();
}

// The values in use: saved ones first, then the env vars. '' = none.
export function getSetup() {
  if (!saved) loadSetup();
  return {
    ngrokToken: saved.ngrokToken || env('NGROK_AUTHTOKEN'),
    ngrokDomain: saved.ngrokDomain || env('NGROK_DOMAIN'),
    hostCode: saved.hostCode || env('HOST_CODE'),
  };
}

// What the setup page may see (never the token or the host code themselves).
export function setupView() {
  const { ngrokToken, ngrokDomain, hostCode } = getSetup();
  return {
    hasToken: Boolean(ngrokToken),
    tokenEnd: ngrokToken ? ngrokToken.slice(-4) : '',
    ngrokDomain,
    hostCodeSet: Boolean(hostCode),
  };
}

// "https://my-name.ngrok-free.app/" → "my-name.ngrok-free.app". Returns '' or the cleaned hostname, or null if invalid.
function cleanDomain(value) {
  const text = value.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
  if (!text) return '';
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(text) && text.length <= 253
    ? text
    : null;
}

// patch = { ngrokToken?, ngrokDomain?, hostCode? } (strings). A blank token or host code keeps the
// saved one (the page never shows them); a blank domain removes it. All checked first, then saved.
// Returns { ok: true, setup: setupView() } or { ok: false, error }.
export function updateSetup(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, error: 'Nothing to save' };
  if (!saved) loadSetup();
  const next = { ...saved };
  const text = (key) => (typeof patch[key] === 'string' ? patch[key].trim() : undefined);

  const token = text('ngrokToken');
  if (token) {
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) {
      return { ok: false, error: 'That ngrok token does not look right: copy it again from your ngrok dashboard' };
    }
    next.ngrokToken = token;
  }

  const domain = text('ngrokDomain');
  if (domain !== undefined) {
    const cleaned = cleanDomain(domain);
    if (cleaned === null) return { ok: false, error: 'The domain should look like my-name.ngrok-free.app' };
    next.ngrokDomain = cleaned;
  }

  const code = text('hostCode');
  if (code) {
    if (!/^\S{4,32}$/.test(code)) return { ok: false, error: 'Host code: 4 to 32 characters, no spaces' };
    next.hostCode = code;
  }

  if (!(next.ngrokToken || env('NGROK_AUTHTOKEN'))) return { ok: false, error: 'Paste your ngrok token' };
  if (!(next.hostCode || env('HOST_CODE'))) return { ok: false, error: 'Choose a host code' };

  saved = next;
  write();
  return { ok: true, setup: setupView() };
}

function write() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(saved, null, 2));
  fs.renameSync(tmp, FILE);
}
