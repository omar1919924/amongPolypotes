// Makes a printable sheet of the mission QR codes: `npm run missions-qr` → data/missions.html.
// Open it in a browser and print (Ctrl+P → printer or "Save as PDF"), then stick each code where
// its mission is played. Uses the same file as the server, so printed codes match the game.
// The host page can do the same from the browser ("Badges & printing" → Print mission codes).

import fs from 'node:fs';
import path from 'node:path';
import { loadMissionCodes } from '../src/missionCodes.js';
import { missionSheetHtml } from '../src/sheets.js';

const { added, file } = loadMissionCodes();
const outFile = path.join(path.dirname(file), 'missions.html');
const { html, count } = await missionSheetHtml();

fs.writeFileSync(outFile, html);
console.log(`${count} mission QR codes${added ? ` (${added} new)` : ''} written to:`);
console.log(outFile);
console.log('Open it in a browser and print it (Ctrl+P).');
