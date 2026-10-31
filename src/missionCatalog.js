// The missions the game knows: id, major and title, read from missions/list.js (the same list the
// phones play from). Mission modules only touch the DOM inside start(), so importing them in node
// is safe.

import { missions } from '../missions/list.js';

const catalog = missions.map(({ id, major, title }) => ({ id, major, title }));

// [{ id, major, title }, ...]
export function getMissionCatalog() {
  return catalog;
}

// { id, major, title } or null.
export function findMission(id) {
  return catalog.find((m) => m.id === id) ?? null;
}
