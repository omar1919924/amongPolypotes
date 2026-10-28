// H1: "Crewmates alive: 2 / 3", shown to everyone during a game.
// Fills every .crew-count element: one on the page, one on the death screen
// (which covers the page, so dead players still see it).

export function showCrewCount({ alive, total }) {
  for (const el of document.querySelectorAll('.crew-count')) {
    el.textContent = `Crewmates alive: ${alive} / ${total}`;
    el.hidden = false;
  }
}
