// The "You are killed" screen. It covers the whole page, so a dead player can't use
// anything else. The server sends it again after a reload (`again: true`).

const deadEl = document.getElementById('dead');
const titleEl = deadEl.querySelector('span');

// ejected (J3): the meeting voted this player out, instead of a kill.
export function showDead({ again = false, ejected = false } = {}) {
  if (ejected) titleEl.innerHTML = '🗳️<br>You were voted out';
  deadEl.hidden = false;
  // Long buzz only at the moment of the kill, not on every reload.
  if (!again && navigator.vibrate) navigator.vibrate([300, 100, 300]);
}
