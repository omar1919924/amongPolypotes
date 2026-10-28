// G3: "Already in the game? Scan your badge". Shown to a phone the server doesn't know
// while a game is in progress (lost ID: new browser, private tab, new link…).

const sectionEl = document.getElementById('recover');
const btn = document.getElementById('recover-btn');
const msgEl = document.getElementById('recover-msg');

export function initRecover(onClick) {
  btn.addEventListener('click', onClick);
}

export function setRecoverVisible(visible) {
  sectionEl.hidden = !visible;
}

export function showRecoverMessage(text) {
  msgEl.textContent = text;
}
