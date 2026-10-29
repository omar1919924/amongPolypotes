// Missions playground: play any mission directly, without the game (no badges, host or sockets).
// /missions            -> list of missions
// /missions?m=<id>     -> starts that mission right away

import { missions } from './list.js';

const listEl = document.getElementById('list');
const playEl = document.getElementById('play');
const stageEl = document.getElementById('stage');
const titleEl = document.getElementById('mission-title');
const doneEl = document.getElementById('done');
const errorEl = document.getElementById('error');

let cleanup = null;

// Show crashes on the page: no devtools on a phone.
function showError(err) {
  errorEl.hidden = false;
  errorEl.textContent = `⚠️ ${err?.stack || err?.message || err}`;
}
window.addEventListener('error', (e) => showError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showError(e.reason));

function showList() {
  stop();
  document.body.classList.remove('playing');
  leaveFullscreen();
  history.replaceState(null, '', location.pathname);
  playEl.hidden = true;
  listEl.hidden = false;
  listEl.replaceChildren(
    ...missions.map((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mission-card';
      btn.innerHTML = '<span class="major"></span><span class="name"></span>';
      btn.querySelector('.major').textContent = m.major;
      btn.querySelector('.name').textContent = m.title;
      btn.addEventListener('click', () => play(m, true));
      return btn;
    }),
  );
}

// fromTap: started by a tap, so the browser lets us go real full screen (not on iPhone: the page
// still fills the screen with CSS).
function play(mission, fromTap = false) {
  stop();
  document.body.classList.add('playing');
  if (fromTap) enterFullscreen();
  history.replaceState(null, '', `?m=${encodeURIComponent(mission.id)}`);
  listEl.hidden = true;
  playEl.hidden = false;
  doneEl.hidden = true;
  errorEl.hidden = true;
  titleEl.textContent = `${mission.major} — ${mission.title}`;
  try {
    cleanup = mission.start(stageEl, {
      onDone: () => {
        doneEl.hidden = false;
        if (navigator.vibrate) navigator.vibrate([100, 60, 100]);
      },
    });
  } catch (err) {
    showError(err);
  }
  document.getElementById('again').onclick = () => play(mission);
}

function enterFullscreen() {
  const root = document.documentElement;
  if (document.fullscreenElement || !root.requestFullscreen) return;
  root.requestFullscreen()
    .then(() => screen.orientation?.lock?.('portrait')) // missions are made for portrait
    .catch(() => {}); // not allowed: the CSS full-page layout is enough
}

function leaveFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

function stop() {
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  stageEl.replaceChildren();
}

document.getElementById('back').addEventListener('click', showList);

const wanted = new URLSearchParams(location.search).get('m');
const mission = missions.find((m) => m.id === wanted);
if (mission) play(mission);
else showList();
