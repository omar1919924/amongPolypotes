// Host view of the lobby: two tabs, "Waiting for scan" and "Ready".
// K9: each player has a Ban button (onBan(player), player = { name, handle, badgeNumber? }).

import { fillList, setCount } from './hostTabs.js';

// lobby: { waiting: [{ name, handle }], ready: [{ name, badgeNumber, handle }] }
export function renderHostLobby({ waiting, ready }, onBan) {
  const row = (text) => (li, p) => {
    li.textContent = text(p);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'row-ban';
    btn.textContent = 'Ban';
    btn.addEventListener('click', () => onBan(p));
    li.append(btn);
  };
  fillList('list-waiting', waiting, row((p) => p.name), 'Nobody is waiting');
  fillList('list-ready', ready, row((p) => `#${p.badgeNumber} — ${p.name}`), 'Nobody has scanned a badge yet');
  setCount('count-waiting', waiting.length);
  setCount('count-ready', ready.length);
}
