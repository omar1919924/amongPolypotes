// L2: the server opens its own public https link with ngrok (npm @ngrok/ngrok, no ngrok program to
// install), so phones can reach the game from anywhere and the camera works (it needs https).
// No sockets here. The token and domain come from src/setup.js.

import ngrok from '@ngrok/ngrok';

let listener = null;
let status = { state: 'off', url: null, error: null }; // state: off | starting | on | error
let attempt = 0; // a newer start wins over an older one still connecting

// { state, url, error } (a copy).
export function tunnelStatus() {
  return { ...status };
}

// ngrok's errors in plain words (the original first line is kept for anything else).
function explain(err) {
  const code = err?.errorCode || err?.code || '';
  const message = String(err?.message || err || 'unknown error');
  if (code === 'ERR_NGROK_105' || code === 'ERR_NGROK_107') {
    return 'ngrok did not accept this token. Copy it again from dashboard.ngrok.com (Your Authtoken).';
  }
  if (code === 'ERR_NGROK_108') {
    return 'Free ngrok accounts allow one ngrok at a time. Close ngrok on any other computer or window, then Save again.';
  }
  if (/domain/i.test(message) && /(not|reserved|own|found)/i.test(message)) {
    return `ngrok refused the domain: check it is the one shown in your ngrok dashboard (Domains), or leave it empty. (${code || 'error'})`;
  }
  return `ngrok: ${message.split('\n')[0]}${code && !message.includes(code) ? ` (${code})` : ''}`;
}

// Closes the old link (if any) and opens a new one to this server. Resolves to tunnelStatus(); never throws.
export async function startTunnel({ token, domain, port }) {
  const mine = ++attempt;
  // 'starting' at once, so the page polling right after Save never sees 'off'.
  status = token ? { state: 'starting', url: null, error: null } : { state: 'off', url: null, error: null };
  await closeListeners();
  if (mine !== attempt || !token) return tunnelStatus();
  try {
    const opened = await ngrok.forward({
      addr: Number(port),
      authtoken: token,
      ...(domain ? { domain } : {}),
      onStatusChange: (change) => {
        if (mine !== attempt) return;
        if (change === 'closed') status = { ...status, state: 'starting', error: 'Connection to ngrok lost, reconnecting…' };
        if (change === 'connected') status = { ...status, state: 'on', error: null };
      },
    });
    if (mine !== attempt) {
      await opened.close().catch(() => {});
      return tunnelStatus();
    }
    listener = opened;
    status = { state: 'on', url: opened.url(), error: null };
    console.log(`Public link (ngrok): ${status.url}`);
  } catch (err) {
    if (mine !== attempt) return tunnelStatus();
    status = { state: 'error', url: null, error: explain(err) };
    console.warn(`ngrok could not start: ${status.error}`);
  }
  return tunnelStatus();
}

export async function stopTunnel() {
  attempt += 1;
  status = { state: 'off', url: null, error: null };
  await closeListeners();
}

async function closeListeners() {
  const old = listener;
  listener = null;
  if (old) await old.close().catch(() => {});
  // Closing the last listener also ends the ngrok session (a free account allows only one); disconnect()
  // closes anything left over, e.g. a listener that finished opening after a newer Save.
  await ngrok.disconnect().catch(() => {});
}
