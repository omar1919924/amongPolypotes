// Shows the lobby's player list. `players` is [{ name }, ...] from the server.

const listEl = document.getElementById('player-list');
const countEl = document.getElementById('player-count');

export function renderPlayerList(players) {
  listEl.replaceChildren(
    ...players.map((p) => {
      const li = document.createElement('li');
      li.textContent = p.name; // textContent, so a name can't inject HTML
      return li;
    }),
  );
  countEl.textContent = `Players (${players.length})`;
}
