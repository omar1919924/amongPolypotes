// I6: team mission progress "Missions: 4 / 8", shown to everyone during a game.
// Fills every .mission-progress element (one on the page, one on the death screen), like crewCount.js.

export function showMissionProgress({ done, total }) {
  for (const el of document.querySelectorAll('.mission-progress')) {
    el.hidden = total === 0;
    const label = el.querySelector('.mission-progress-label');
    const fill = el.querySelector('.mission-progress-fill');
    if (label) label.textContent = `Missions: ${done} / ${total}`;
    else el.textContent = `Missions: ${done} / ${total}`;
    if (fill) fill.style.width = `${total ? (done / total) * 100 : 0}%`;
  }
}
