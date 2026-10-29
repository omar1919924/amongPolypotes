import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { registerSocketHandlers } from './src/sockets.js';
import { getHostCode } from './src/host.js';
import { loadBadges } from './src/badges.js';
import { loadSave, SAVE_FILE } from './src/save.js';
import { importPlayers } from './src/players.js';
import { importGame } from './src/game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const PORT = process.env.PORT || 3000;

// `extensions` lets /host serve public/host.html.
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
// Browser libraries from node_modules (e.g. /vendor/jsQR.js for reading QR codes).
app.use('/vendor', express.static(path.join(__dirname, 'node_modules', 'jsqr', 'dist')));
// Missions playground (isolated from the game for now): /missions, /missions?m=robot-maze
// no-store: phones must never keep an old copy of a mission while it's being worked on.
app.use('/missions', express.static(path.join(__dirname, 'missions'), {
  setHeaders: (res) => res.set('Cache-Control', 'no-store'),
}));

const badgePool = loadBadges();

// G2: pick up the game where it was before the restart.
const save = loadSave();
if (save) {
  importPlayers(save.players);
  importGame(save.game);
}

registerSocketHandlers(io);

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Host code: ${getHostCode()}`);
  console.log(
    `Badges: ${badgePool.badges.length} ${badgePool.created ? 'created in' : 'loaded from'} ${badgePool.file}`,
  );
  console.log(
    save
      ? `Game restored from ${SAVE_FILE} (${save.game?.state ?? 'lobby'}, ${save.players?.length ?? 0} players)`
      : 'No saved game, starting fresh',
  );
});
