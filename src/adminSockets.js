// K3: the host sets up the badges and prints the sheets from the host page (what used to need
// `npm run badges` and editing data/ by hand). Thin handler: the rules are in src/badges.js and
// src/sheets.js. Adding or replacing badges is only possible in the lobby; printing works any time
// (e.g. to reprint a lost badge mid-game). The sheets hold the secret tokens: host code required.
// K4: the host also downloads a backup kit (badges, mission codes, settings) and loads it back (lobby only).

import { checkHostCode } from './host.js';
import { getGameState } from './game.js';
import { clearBadges, getPlayers } from './players.js';
import { clearRecoveries } from './recovery.js';
import { addBadges, replaceAllBadges } from './badges.js';
import { badgeSheetHtml, missionSheetHtml } from './sheets.js';
import { broadcastHostView, HOSTS_ROOM, replier, saveGame, sendHostMissions } from './emit.js';
import { applyKit, exportKit, validateKit } from './kit.js';

export function registerAdminHandlers(io, socket) {
  socket.on('add_badges', (data, reply) => handleAddBadges(io, socket, data, reply));
  socket.on('replace_badges', (data, reply) => handleReplaceBadges(io, socket, data, reply));
  socket.on('get_badge_sheet', (data, reply) => handleSheet(socket, data, reply, badgeSheetHtml, 'badge sheet'));
  socket.on('get_mission_sheet', (data, reply) => handleSheet(socket, data, reply, missionSheetHtml, 'mission sheet'));
  socket.on('export_kit', (data, reply) => handleExportKit(socket, data, reply));
  socket.on('import_kit', (data, reply) => handleImportKit(io, socket, data, reply));
}

// null when the host may go on, otherwise the { ok: false, error } to answer.
function refusal(socket, data, { lobbyOnly = false } = {}) {
  const auth = checkHostCode(socket, data?.code);
  if (!auth.ok) return auth;
  if (lobbyOnly && getGameState() !== 'lobby') {
    return { ok: false, error: 'Badges can only be changed in the lobby (end the game first)' };
  }
  return null;
}

// data = { code, count }: more badges, numbered after the last one. Old badges keep working.
function handleAddBadges(io, socket, data, reply) {
  const respond = replier(reply);
  const no = refusal(socket, data, { lobbyOnly: true });
  if (no) return respond(no);
  const result = addBadges(data?.count);
  if (!result.ok) return respond(result);
  console.log(`BADGES: ${result.added} added (${result.total} in total)`);
  respond(result);
  broadcastHostView(io);
}

// data = { code, count }: all new badges. Every printed badge stops working, so everyone scans again.
function handleReplaceBadges(io, socket, data, reply) {
  const respond = replier(reply);
  const no = refusal(socket, data, { lobbyOnly: true });
  if (no) return respond(no);
  const result = replaceAllBadges(data?.count);
  if (!result.ok) return respond(result);
  clearBadges(); // players lose the badge they claimed: it doesn't exist any more
  clearRecoveries();
  saveGame();
  console.log(`BADGES REPLACED: ${result.total} new badges, ${getPlayers().length} players must scan again`);
  respond(result);
  io.emit('game_restart'); // phones reload into the lobby and show the badge scanner
  broadcastHostView(io);
}

// data = { code }: { ok, html, count } with the printable page.
async function handleSheet(socket, data, reply, build, what) {
  const respond = replier(reply);
  const no = refusal(socket, data);
  if (no) return respond(no);
  try {
    const { html, count } = await build();
    console.log(`${what} sent to a host (${count} cards)`);
    respond({ ok: true, html, count });
  } catch (err) {
    console.error(`Could not make the ${what}:`, err);
    respond({ ok: false, error: `Could not make the ${what}` });
  }
}

// K4 data = { code }: { ok, kit } to download.
function handleExportKit(socket, data, reply) {
  const respond = replier(reply);
  const no = refusal(socket, data);
  if (no) return respond(no);
  console.log('backup kit sent to a host');
  respond({ ok: true, kit: exportKit() });
}

// K4 data = { code, kit }: put a downloaded kit back. The badges may be different from the ones players
// hold, so everyone loses their badge and scans again (like replacing the badges).
function handleImportKit(io, socket, data, reply) {
  const respond = replier(reply);
  const no = refusal(socket, data, { lobbyOnly: true });
  if (no) return respond(no);
  const checked = validateKit(data?.kit);
  if (!checked.ok) {
    console.log(`backup refused (${checked.error})`);
    return respond(checked);
  }
  const applied = applyKit(checked.clean);
  clearBadges();
  clearRecoveries();
  saveGame();
  console.log(`BACKUP RESTORED: ${applied.badges} badges, ${applied.missions} mission codes`);
  respond({ ok: true, ...applied });
  io.emit('game_restart');
  sendHostMissions(io.to(HOSTS_ROOM));
  broadcastHostView(io); // also carries the settings and the badge count
}
