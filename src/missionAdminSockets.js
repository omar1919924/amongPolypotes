// I8: the host says where each mission's QR code is stuck. Thin handler: the rules (cleaning the text,
// saving it next to the tokens) are in src/missionCodes.js.

import { checkHostCode } from './host.js';
import { getMissionsOf } from './game.js';
import { getPlayers } from './players.js';
import { HOSTS_ROOM, playerRoom, replier, sendHostMissions, sendMyMissions } from './emit.js';
import { setLocation } from './missionCodes.js';

export function registerMissionAdminHandlers(io, socket) {
  socket.on('set_mission_location', (data, reply) => handleSetLocation(io, socket, data, reply));
}

// data = { code, missionId, location }
function handleSetLocation(io, socket, data, reply) {
  const respond = replier(reply);
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) {
    console.log('mission location rejected:', auth.error);
    return respond(auth);
  }
  const result = setLocation(data?.missionId, data?.location);
  if (!result.ok) {
    console.log(`mission location rejected (${result.error})`);
    return respond(result);
  }
  console.log(`mission ${data.missionId} is now at "${result.location}"`);
  respond(result);
  sendHostMissions(io.to(HOSTS_ROOM)); // every host page shows the new place
  // Phones that already have a mission list (a game is on) show it right away.
  for (const { playerId } of getPlayers()) {
    if (getMissionsOf(playerId).length) sendMyMissions(io.to(playerRoom(playerId)), playerId);
  }
}
