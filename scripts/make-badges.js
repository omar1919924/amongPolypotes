// Makes a printable sheet of all badges: `npm run badges` → data/badges.html.
// Open it in a browser and print (Ctrl+P → printer or "Save as PDF").
// Uses the same badge file as the server, so printed badges match the game.

import fs from 'node:fs';
import path from 'node:path';
import { loadBadges } from '../src/badges.js';
import { makeQrSvg } from '../src/qr.js';

const { badges, created, file } = loadBadges();
const outFile = path.join(path.dirname(file), 'badges.html');

// The token is only inside the QR, never printed as text,
// so nobody can copy it without scanning the badge.
const cards = await Promise.all(
  badges.map(
    async ({ number, token }) => `
    <div class="card">
      <div class="info">
        <div class="game">amongPolypotes</div>
        <div class="label">Badge</div>
        <div class="number">#${number}</div>
      </div>
      <div class="qr">${await makeQrSvg(token)}</div>
    </div>`,
  ),
);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>amongPolypotes — badges</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .sheet { display: grid; grid-template-columns: repeat(2, 90mm); gap: 6mm; justify-content: center; }
  .card {
    width: 90mm; height: 62mm; box-sizing: border-box;
    border: 1px dashed #888; /* cutting guide */
    display: flex; align-items: center; justify-content: space-between;
    padding: 4mm; break-inside: avoid;
  }
  .info { display: flex; flex-direction: column; justify-content: center; }
  .game { font-size: 9pt; letter-spacing: 0.5pt; }
  .label { font-size: 11pt; margin-top: 4mm; }
  .number { font-size: 44pt; font-weight: bold; line-height: 1; }
  .qr svg { width: 50mm; height: 50mm; display: block; }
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
console.log(`${badges.length} badges ${created ? 'created and ' : ''}written to:`);
console.log(outFile);
console.log('Open it in a browser and print it (Ctrl+P).');
