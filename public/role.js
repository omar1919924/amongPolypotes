// Shows this player's own role, sent privately by the server when the game starts.
//
// The role is secret: other players look at your phone, so an imposter or crewmate role is only
// shown for a few seconds when the game starts, then replaced by an identical "role hidden" block
// (the same for both roles, so it gives nothing away). Holding the peek button shows it again for as
// long as you hold. A reload starts hidden. Spectators aren't secret: their message stays visible.

const roleEl = document.getElementById('role');
const peekBtn = document.getElementById('role-peek');

const REVEAL_MS = 6000; // how long the role stays on screen when the game starts

const LABELS = {
  imposter: 'You are the IMPOSTER',
  crewmate: 'You are a CREWMATE',
  spectator: "You're not in this game (no badge scanned). Wait for the next one.",
};
const SECRET = new Set(['imposter', 'crewmate']);
const PEEK_TEXT = 'Hold to see my role';

let secretRole = null; // 'imposter' | 'crewmate' while this phone keeps its role hidden
let partners = []; // K6: the other imposters' names (imposters only), shown with the role
let revealTimer = null; // the hide-after-REVEAL_MS timeout
let countdownTimer = null; // the "Hiding in 5s" ticker on the peek button
let holding = false;

// Called with the player's role. reveal: true only at the moment the game starts (the `role` event):
// then the role is shown for REVEAL_MS. Any other call (reload, reconnect) keeps it hidden.
export function showRole({ role, partners: team = [] }, { reveal = false } = {}) {
  stopTimers();
  holding = false;
  announcePeek();
  secretRole = SECRET.has(role) ? role : null;
  partners = role === 'imposter' ? team : [];
  peekBtn.hidden = !secretRole;
  peekBtn.textContent = PEEK_TEXT;
  if (!secretRole) {
    roleEl.textContent = LABELS[role] ?? '';
    roleEl.dataset.role = role ?? '';
    roleEl.hidden = !LABELS[role];
    return;
  }
  if (reveal) revealFor(REVEAL_MS);
  else hide();
}

// Tells cooldown.js whether the player is holding the peek button (it shows the kill countdown then).
function announcePeek() {
  document.dispatchEvent(new CustomEvent('role-peek', { detail: { holding } }));
}

// "You are the IMPOSTER", and for an imposter with a team: "…\nWith: Alice, Bob" (only while the role is shown).
function secretLabel() {
  if (secretRole === 'imposter' && partners.length) return `${LABELS.imposter}. With: ${partners.join(', ')}`;
  return LABELS[secretRole];
}

function paint() {
  roleEl.textContent = secretLabel();
  roleEl.dataset.role = secretRole;
  roleEl.hidden = false;
}

// Same look for the imposter and for a crewmate.
function hide() {
  roleEl.textContent = 'Role hidden';
  roleEl.dataset.role = 'hidden';
  roleEl.hidden = false;
}

function stopTimers() {
  clearTimeout(revealTimer);
  clearInterval(countdownTimer);
  revealTimer = countdownTimer = null;
}

// The start-of-game reveal: show the role, count down on the button, then hide it.
function revealFor(ms) {
  paint();
  const endsAt = Date.now() + ms;
  const tick = () => {
    peekBtn.textContent = `Hiding in ${Math.max(1, Math.ceil((endsAt - Date.now()) / 1000))}s`;
  };
  tick();
  countdownTimer = setInterval(tick, 250);
  revealTimer = setTimeout(() => {
    stopTimers();
    peekBtn.textContent = PEEK_TEXT;
    if (!holding) hide();
  }, ms);
}

// Hold the button to see the role, let go to hide it again.
function peekStart(e) {
  if (!secretRole) return;
  e.preventDefault();
  holding = true;
  paint();
  announcePeek();
}

function peekEnd() {
  if (!holding) return;
  holding = false;
  announcePeek();
  if (!revealTimer) hide(); // the start-of-game reveal may still be running: leave it alone
}

peekBtn.addEventListener('pointerdown', peekStart);
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) peekBtn.addEventListener(type, peekEnd);
peekBtn.addEventListener('contextmenu', (e) => e.preventDefault()); // long press must not open a menu
peekBtn.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) peekStart(e);
});
peekBtn.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') peekEnd();
});
// Leaving the page or switching apps while holding must not leave the role on screen.
window.addEventListener('blur', peekEnd);
