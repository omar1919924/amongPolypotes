// Every mission the playground can run. Adding a mission = one import + one entry.
// Each mission: { id, major, title, start(container, { onDone }) -> cleanup }.
// Missions only use the DOM inside `container` (no sockets, no game state), so the same files
// can be plugged into the game later.

import robotMaze from './robotics/robotMaze.js';
import antivirus from './computer-science/antivirus.js';

export const missions = [robotMaze, antivirus];
