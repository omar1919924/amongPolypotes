// L2: the /setup page (paste the ngrok token, choose the host code, get the public link + join QR).
// Plain HTTP, no sockets. Only for the computer running the game: requests that come through the
// ngrok link are refused, so players can never see or change the setup. The page files are in
// setup/ (not public/), so they are only served through this guard.

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSetup, loadSetup, setupView, updateSetup } from './setup.js';
import { startTunnel, tunnelStatus } from './tunnel.js';
import { setHostCode } from './host.js';
import { makeQrSvg } from './qr.js';

const PAGE_DIR = fileURLToPath(new URL('../setup/', import.meta.url));
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

const hostnameOf = (value) => {
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname.toLowerCase();
  } catch {
    return '';
  }
};

// Is this request from the computer running the game (and not through ngrok)?
// - ngrok always adds x-forwarded-for, and keeps its own public Host: both are refused.
// - The Host check also stops a web page from reaching this one through a DNS trick.
// - Outside Docker the connection must come from this computer. In Docker (SETUP_LOCAL_PORT=1) the
//   address is Docker's own, but docker-compose.yml only publishes the port on 127.0.0.1.
export function isLocalRequest(req) {
  if (req.headers['x-forwarded-for'] !== undefined) return false;
  if (!LOCAL_HOSTS.includes(hostnameOf(req.headers.host || ''))) return false;
  const origin = req.headers.origin;
  if (origin !== undefined && !LOCAL_HOSTS.includes(hostnameOf(origin))) return false;
  if (process.env.SETUP_LOCAL_PORT === '1') return true;
  return LOOPBACK.includes(req.socket?.remoteAddress || '');
}

// Opens the tunnel without waiting for it (the page polls the status).
function openTunnel(port) {
  const { ngrokToken, ngrokDomain } = getSetup();
  startTunnel({ token: ngrokToken, domain: ngrokDomain, port });
}

// At server start: the saved host code and, if a token is known, the public link.
export function applySavedSetup(port) {
  const setup = loadSetup();
  setHostCode(setup.hostCode);
  if (setup.ngrokToken) openTunnel(port);
  return setupView();
}

async function statusBody() {
  const tunnel = tunnelStatus();
  return {
    setup: setupView(),
    tunnel,
    joinQrSvg: tunnel.url ? await makeQrSvg(tunnel.url) : null,
  };
}

export function createSetupRouter({ port }) {
  const router = express.Router();

  router.use((req, res, next) => {
    if (isLocalRequest(req)) return next();
    res.status(403).type('text').send(`The setup page only opens on the computer running the game: http://localhost:${port}/setup`);
  });

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', (req, res) => res.sendFile(path.join(PAGE_DIR, 'setup.html')));
  router.get('/setup.js', (req, res) => res.sendFile(path.join(PAGE_DIR, 'setup.js')));

  router.get('/api/status', async (req, res) => res.json(await statusBody()));

  // body = { ngrokToken?, ngrokDomain?, hostCode? }: blank token / host code = keep the saved one.
  router.post('/api/save', express.json({ limit: '4kb' }), async (req, res) => {
    const before = getSetup();
    const result = updateSetup(req.body);
    if (!result.ok) return res.status(400).json(result);
    const after = getSetup();
    setHostCode(after.hostCode);
    // Only a new token or domain (or a link that isn't working) needs a new tunnel: changing only
    // the host code keeps the same link for the players.
    const linkChanged = before.ngrokToken !== after.ngrokToken || before.ngrokDomain !== after.ngrokDomain;
    if (linkChanged || tunnelStatus().state !== 'on') openTunnel(port);
    res.json({ ok: true, hostCodeChanged: before.hostCode !== after.hostCode, ...(await statusBody()) });
  });

  return router;
}
