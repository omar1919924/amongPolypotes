// L2: the setup page. Talks to src/setupRoutes.js over plain HTTP (no sockets): reads the status,
// saves the token / domain / host code, and shows the public link + join QR once ngrok is on.

const $ = (id) => document.getElementById(id);
const form = $('setup-form');
const statusLine = $('status');
const logLine = $('log');

let editing = false; // the form was opened with "Change settings"
let pollTimer = null;

function setStatus(text, kind = '') {
  statusLine.textContent = text;
  statusLine.className = kind ? `is-${kind}` : '';
}

function showForm(show, { canCancel = false } = {}) {
  form.hidden = !show;
  $('cancel-btn').hidden = !canCancel;
  $('edit-btn').hidden = show;
}

function render({ setup, tunnel, joinQrSvg }) {
  $('token-saved').textContent = setup.hasToken ? `(saved, ends with …${setup.tokenEnd}; leave empty to keep it)` : '';
  $('code-saved').textContent = setup.hostCodeSet ? '(saved; leave empty to keep it)' : '';
  $('host-code').required = !setup.hostCodeSet;
  $('ngrok-token').required = !setup.hasToken;
  if (document.activeElement !== $('ngrok-domain')) $('ngrok-domain').value = setup.ngrokDomain || '';

  const on = tunnel.state === 'on' && tunnel.url;
  $('ready').hidden = !on;
  if (on) {
    $('public-url').textContent = tunnel.url;
    $('host-public').textContent = `${tunnel.url}/host`;
    $('join-qr').innerHTML = joinQrSvg || ''; // SVG made by the server from the link
  }

  if (!setup.hasToken || !setup.hostCodeSet) {
    setStatus('Not set up yet: paste your ngrok token and choose a host code.', 'warn');
    showForm(true);
  } else if (tunnel.state === 'starting') {
    setStatus(tunnel.error || 'Opening the public link…', 'warn');
    showForm(editing, { canCancel: true });
  } else if (tunnel.state === 'error') {
    setStatus(tunnel.error, 'danger');
    showForm(true, { canCancel: false });
  } else if (on) {
    setStatus('The game is online.');
    showForm(editing, { canCancel: true });
  } else {
    setStatus('The public link is not open. Save again to retry.', 'warn');
    showForm(true);
  }

  clearTimeout(pollTimer);
  if (tunnel.state === 'starting') pollTimer = setTimeout(refresh, 2000);
}

async function refresh() {
  try {
    const res = await fetch('/setup/api/status', { cache: 'no-store' });
    if (!res.ok) throw new Error(await res.text());
    render(await res.json());
  } catch (err) {
    setStatus(`Can't reach the game: ${err.message}`, 'danger');
    clearTimeout(pollTimer);
    pollTimer = setTimeout(refresh, 3000);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = {
    ngrokToken: $('ngrok-token').value.trim(),
    ngrokDomain: $('ngrok-domain').value.trim(),
    hostCode: $('host-code').value.trim(),
  };
  $('save-btn').disabled = true;
  logLine.textContent = 'Saving…';
  try {
    const res = await fetch('/setup/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }));
    if (!data.ok) {
      logLine.textContent = data.error;
      return;
    }
    $('ngrok-token').value = '';
    $('host-code').value = '';
    editing = false;
    logLine.textContent = data.hostCodeChanged && body.hostCode
      ? 'Saved. New host code: host pages already open must log in again with it.'
      : 'Saved.';
    render(data);
  } catch (err) {
    logLine.textContent = `Could not save: ${err.message}`;
  } finally {
    $('save-btn').disabled = false;
  }
});

$('edit-btn').addEventListener('click', () => {
  editing = true;
  showForm(true, { canCancel: true });
  $('ngrok-token').focus();
});

$('cancel-btn').addEventListener('click', () => {
  editing = false;
  logLine.textContent = '';
  refresh();
});

$('copy-url').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('public-url').textContent);
    logLine.textContent = 'Link copied.';
  } catch {
    logLine.textContent = 'Copy failed: select the link and copy it by hand.';
  }
});

refresh();
