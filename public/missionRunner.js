// I5: plays a mission inside the game page, full screen. The mission modules are the same files as
// the playground (/missions/list.js): { id, title, start(container, { onDone }) -> cleanup }.

const layerEl = document.getElementById('mission-layer');
const titleEl = document.getElementById('mission-title');
const stageEl = document.getElementById('mission-stage');
const doneEl = document.getElementById('mission-done');
const leaveBtn = document.getElementById('mission-leave');

const DONE_SHOWN_MS = 1500;

let cleanup = null;
let closeTimer = null;

leaveBtn.addEventListener('click', closeMission);

// Opens mission `id`; onDone() is called once when the player wins it.
export async function openMission(id, { onDone }) {
  closeMission();
  const { missions } = await import('/missions/list.js');
  const mission = missions.find((m) => m.id === id);
  if (!mission) throw new Error(`Unknown mission: ${id}`);

  titleEl.textContent = mission.title;
  doneEl.hidden = true;
  layerEl.hidden = false;
  document.body.classList.add('in-mission');
  let finished = false;
  cleanup = mission.start(stageEl, {
    onDone: () => {
      if (finished) return;
      finished = true;
      onDone();
      doneEl.hidden = false;
      closeTimer = setTimeout(closeMission, DONE_SHOWN_MS);
    },
  });
}

// Closes the mission (Leave button, death, game over…). Leaving doesn't count: scan again to retry.
export function closeMission() {
  clearTimeout(closeTimer);
  if (cleanup) {
    try {
      cleanup();
    } catch (err) {
      console.error('mission cleanup failed', err);
    }
  }
  cleanup = null;
  stageEl.replaceChildren();
  layerEl.hidden = true;
  document.body.classList.remove('in-mission');
}
