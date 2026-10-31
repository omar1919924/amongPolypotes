// Every mission the playground can run. Adding a mission = one import + one entry.
// Each mission: { id, major, title, start(container, { onDone }) -> cleanup }.
// Missions only use the DOM inside `container` (no sockets, no game state), so the same files
// can be plugged into the game later.

import robotMaze from './robotics/robotMaze.js';
import antivirus from './computer-science/antivirus.js';
import tower from './civil-engineering/stackTower.js';
import flood from './water-engineering/floodVillage.js';
import leakyBall from './water-engineering/leakyBall.js';
import waveCorrection from './electronics/waveCorrection.js';
import gasMaze from './biology/gasMaze.js';
import fillCup from './water-engineering/fillCup.js';

export const missions = [robotMaze, antivirus, tower, flood, leakyBall, waveCorrection, gasMaze, fillCup];
