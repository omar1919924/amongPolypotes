// Host view of the lobby: two tabs, "Waiting for scan" and "Ready".

import { fillList, setCount } from './hostTabs.js';

// lobby: { waiting: [{ name }], ready: [{ name, badgeNumber }] }
export function renderHostLobby({ waiting, ready }) {
  fillList('list-waiting', waiting, (li, p) => (li.textContent = p.name), 'Nobody is waiting');
  fillList(
    'list-ready',
    ready,
    (li, p) => (li.textContent = `#${p.badgeNumber} — ${p.name}`),
    'Nobody has scanned a badge yet',
  );
  setCount('count-waiting', waiting.length);
  setCount('count-ready', ready.length);
}
