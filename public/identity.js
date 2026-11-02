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

// One key per browser, never changed: the server locks each player to one device with it,
// so the same playerId can't be used on two phones. Tabs of the same browser share it.
const DEVICE_KEY = 'deviceKey';

export function getDeviceKey() {
  try {
    let key = localStorage.getItem(DEVICE_KEY);
    if (!key) {
      key = newId();
      localStorage.setItem(DEVICE_KEY, key);
    }
    return key;
  } catch {
    return null; // storage blocked: the playerId isn't kept either, so nothing to lock
  }
}

// G3: this phone's badge was moved to another phone. Forget the old ID: the page becomes
// a new, unknown phone (it can ask to get back in by scanning its badge, if the host agrees).
export function resetPlayerId() {
  return setPlayerId(newId());
}

// crypto.randomUUID only exists on HTTPS or localhost, so fall back on plain http (e.g. LAN IP).
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
