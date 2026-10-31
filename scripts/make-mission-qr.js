// Makes a printable sheet of the mission QR codes: `npm run missions-qr` → data/missions.html.
// Open it in a browser and print (Ctrl+P → printer or "Save as PDF"), then stick each code where
// its mission is played. Uses the same file as the server, so printed codes match the game.

import fs from 'node:fs';
import path from 'node:path';
import { loadMissionCodes } from '../src/missionCodes.js';
import { findMission } from '../src/missionCatalog.js';
import { makeQrSvg } from '../src/qr.js';

const { codes, added, file } = loadMissionCodes();
const outFile = path.join(path.dirname(file), 'missions.html');

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Only missions that still exist in missions/list.js.
const cards = await Promise.all(
  codes
    .map((c) => ({ ...c, mission: findMission(c.id) }))
    .filter((c) => c.mission)
    .map(
      async ({ token, mission }) => `
    <div class="card">
      <div class="major">${escape(mission.major)}</div>
      <div class="title">${escape(mission.title)}</div>
      <div class="qr">${await makeQrSvg(token)}</div>
      <div class="footer">amongPolypotes · scan with the game</div>
    </div>`,
    ),
);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>amongPolypotes — mission QR codes</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .sheet { display: grid; grid-template-columns: repeat(2, 90mm); gap: 6mm; justify-content: center; }
  .card {
    width: 90mm; height: 125mm; box-sizing: border-box;
    border: 1px dashed #888; /* cutting guide */
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    padding: 5mm; text-align: center; break-inside: avoid;
  }
  .major { font-size: 11pt; text-transform: uppercase; letter-spacing: 1pt; }
  .title { font-size: 17pt; font-weight: bold; line-height: 1.15; }
  .qr svg { width: 70mm; height: 70mm; display: block; }
  .footer { font-size: 8pt; color: #444; }
  @media screen { body { padding: 10mm; background: #eee; } .card { background: #fff; } }
</style>
</head>
<body>
<div class="sheet">${cards.join('')}
</div>
</body>
</html>
`;

fs.writeFileSync(outFile, html);
console.log(`${cards.length} mission QR codes${added ? ` (${added} new)` : ''} written to:`);
console.log(outFile);
console.log('Open it in a browser and print it (Ctrl+P).');
