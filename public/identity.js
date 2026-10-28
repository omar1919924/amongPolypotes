// The player's ID, kept in localStorage so it survives a refresh.

const KEY = 'playerId';

export function getPlayerId() {
  let id = null;
  try {
    id = localStorage.getItem(KEY);
  } catch {
    // localStorage can be blocked (private mode); we just get a new ID each time.
  }
  if (!id) {
    id = newId();
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  }
  return id;
}

// G3: the host accepted a badge-scan recovery; from now on this phone is that player.
export function setPlayerId(id) {
  try {
    localStorage.setItem(KEY, id);
    return true;
  } catch {
    return false;
  }
}

// crypto.randomUUID only exists on HTTPS or localhost, so fall back on plain http (e.g. LAN IP).
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
