// Makes a printable sheet of all badges: `npm run badges` → data/badges.html.
// Open it in a browser and print (Ctrl+P → printer or "Save as PDF").
// Uses the same badge file as the server, so printed badges match the game.
// The host page can do the same from the browser ("Badges & printing" → Print badges).

import fs from 'node:fs';
import path from 'node:path';
import { loadBadges } from '../src/badges.js';
import { badgeSheetHtml } from '../src/sheets.js';

const { created, file } = loadBadges();
const outFile = path.join(path.dirname(file), 'badges.html');
const { html, count } = await badgeSheetHtml();

fs.writeFileSync(outFile, html);
console.log(`${count} badges ${created ? 'created and ' : ''}written to:`);
console.log(outFile);
console.log('Open it in a browser and print it (Ctrl+P).');
