// Shows this player's own role, sent privately by the server when the game starts.

const roleEl = document.getElementById('role');

const LABELS = {
  imposter: 'You are the IMPOSTER',
  crewmate: 'You are a CREWMATE',
  spectator: "You're not in this game (no badge scanned). Wait for the next one.",
};

export function showRole({ role }) {
  roleEl.textContent = LABELS[role] ?? '';
  roleEl.dataset.role = role ?? '';
  roleEl.hidden = !LABELS[role];
}
