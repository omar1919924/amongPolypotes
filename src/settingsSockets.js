// K2: the host changes the game's timings from the host page. Thin handler: the rules (ranges, saving)
// are in src/settings.js. Only in the lobby, so a running game never changes its own clock.

import { checkHostCode } from './host.js';
import { getGameState } from './game.js';
import { HOSTS_ROOM, replier, sendHostSettings } from './emit.js';
import { updateSettings } from './settings.js';

export function registerSettingsHandlers(io, socket) {
  socket.on('set_settings', (data, reply) => handleSetSettings(io, socket, data, reply));
}

// data = { code, settings: { gameSeconds, killCooldownSeconds, ... } } (any subset)
function handleSetSettings(io, socket, data, reply) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log('settings rejected:', auth.error);
    return respond(auth);
  }
  if (getGameState() !== 'lobby') {
    return respond({ ok: false, error: 'Settings can only be changed in the lobby (end the game first)' });
  }
  const result = updateSettings(data?.settings);
  if (!result.ok) {
    console.log(`settings rejected (${result.error})`);
    return respond(result);
  }
  console.log('settings saved:', JSON.stringify(result.settings));
  respond({ ok: true });
  sendHostSettings(io.to(HOSTS_ROOM)); // every host page shows the new values
}
