import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { registerSocketHandlers } from './src/sockets.js';
import { getHostCode } from './src/host.js';
import { loadBadges } from './src/badges.js';
import { loadMissionCodes } from './src/missionCodes.js';
import { loadSave, SAVE_FILE } from './src/save.js';
import { importPlayers } from './src/players.js';
import { importGame } from './src/game.js';
import { importMeeting } from './src/meeting.js';
import { startTicker } from './src/ticker.js';
import { applySavedSetup, createSetupRouter } from './src/setupRoutes.js';

// K1: a bug in one handler must not stop a game that is being played. Log it and keep running (the game
// is saved after every change anyway, so even a real restart picks it up again).
process.on('uncaughtException', (err) => console.error('Uncaught error (the server keeps running):', err));
process.on('unhandledRejection', (err) => console.error('Unhandled rejection (the server keeps running):', err));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const PORT = process.env.PORT || 3000;

// L2: /setup (ngrok token, host code, public link), only for this computer. Before the static files.
app.use('/setup', createSetupRouter({ port: PORT }));
// `extensions` lets /host serve public/host.html.
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
// Browser libraries from node_modules (e.g. /vendor/jsQR.js for reading QR codes).
app.use('/vendor', express.static(path.join(__dirname, 'node_modules', 'jsqr', 'dist')));
// Mission files, used by the game page (/missions/list.js) and the test playground
// (/missions, /missions?m=robot-maze). no-store: phones never keep an old copy of a mission.
app.use('/missions', express.static(path.join(__dirname, 'missions'), {
  setHeaders: (res) => res.set('Cache-Control', 'no-store'),
}));

// L2: the host code chosen on /setup, and the public ngrok link if a token was saved.
const setup = applySavedSetup(PORT);

const badgePool = loadBadges();
const missionCodes = loadMissionCodes();

// G2: pick up the game where it was before the restart.
const save = loadSave();
if (save) {
  importPlayers(save.players);
  importGame(save.game);
  importMeeting(save.meeting);
}

registerSocketHandlers(io);
startTicker(io); // J1: ends the game when the clock runs out; J2: ends a meeting when its time is up

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Setup page (ngrok token, host code, public link): http://localhost:${PORT}/setup`);
  console.log(`Host code: ${getHostCode()}`);
  if (!setup.hasToken) console.log('No ngrok token yet: open the setup page to get a public link for the phones');
  console.log(
    `Badges: ${badgePool.badges.length} ${badgePool.created ? 'created in' : 'loaded from'} ${badgePool.file}`,
  );
  console.log(
    save
      ? `Game restored from ${SAVE_FILE} (${save.game?.state ?? 'lobby'}, ${save.players?.length ?? 0} players)`
      : 'No saved game, starting fresh',
  );
  console.log(
    `Mission QR codes: ${missionCodes.codes.length} in ${missionCodes.file}${missionCodes.added ? ` (${missionCodes.added} new)` : ''}`,
  );
});
