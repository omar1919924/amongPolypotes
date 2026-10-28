import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { registerSocketHandlers } from './src/sockets.js';
import { getHostCode } from './src/host.js';
import { loadBadges } from './src/badges.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const PORT = process.env.PORT || 3000;

// `extensions` lets /host serve public/host.html.
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
// Browser libraries from node_modules (e.g. /vendor/jsQR.js for reading QR codes).
app.use('/vendor', express.static(path.join(__dirname, 'node_modules', 'jsqr', 'dist')));

const badgePool = loadBadges();

registerSocketHandlers(io);

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Host code: ${getHostCode()}`);
  console.log(
    `Badges: ${badgePool.badges.length} ${badgePool.created ? 'created in' : 'loaded from'} ${badgePool.file}`,
  );
});
