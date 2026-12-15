// K9: the "Banned players" panel: who the host banned, with an Unban button each.
// The server only sends { id, name, at } (never the browser key).

import { fillList } from './hostTabs.js';

// bans: [{ id, name, at }] newest first. onUnban(ban) is called when the host presses Unban.
export function renderHostBans(bans, onUnban) {
  document.getElementById('count-bans').textContent = bans.length;
  fillList(
    'ban-list',
    bans,
    (li, b) => {
      const when = new Date(b.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
      li.textContent = `${b.name || '(no name)'} — banned ${when}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Unban';
      btn.addEventListener('click', () => {
        btn.disabled = true;
        onUnban(b);
      });
      li.append(btn);
    },
    'Nobody is banned',
  );
}
