// What the host sees during a game: who is connected, dead, or disconnected. No sockets here.
// Only names and badge numbers: the host page never gets playerIds.

import { getPlayers } from './players.js';
import { countAliveCrewmates, getGameState, getResult, isDead, isParticipant, missionProgress } from './game.js';
import { clockView } from './clock.js';
import { isOnline } from './presence.js';
import { hasRequest } from './recovery.js';

// null in the lobby, otherwise { connected, dead, disconnected, crewmates, missions, clock, result } (lists
// sorted by badge number; crewmates = { alive, total }; missions = { done, total } (I6); clock = { leftMs, running } (J1);
// result = { winner, reason } once over, else null).
// Disconnected entries say whether someone scanned their badge to come back (recoveryRequested).
export function getHostGameView() {
  if (getGameState() === 'lobby') return null;

  const view = {
    connected: [],
    dead: [],
    disconnected: [],
    crewmates: countAliveCrewmates(),
    missions: missionProgress(),
    clock: clockView(), // J1: { leftMs, running }
    result: getResult(),
  };
  const inGame = getPlayers()
    .filter((p) => isParticipant(p.playerId))
    .sort((a, b) => a.badgeNumber - b.badgeNumber);

  for (const p of inGame) {
    const entry = { name: p.name, badgeNumber: p.badgeNumber };
    if (isDead(p.playerId)) view.dead.push(entry);
    else if (isOnline(p.playerId)) view.connected.push(entry);
    else view.disconnected.push({ ...entry, recoveryRequested: hasRequest(p.playerId) });
  }
  return view;
}
