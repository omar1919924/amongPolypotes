// The imposter's kill countdown: "⏳ Next kill in 23s", then "Kill ready".
// The server sends how many ms are left; we count down from that locally,
// so it doesn't matter if the phone's clock is wrong.
//
// The countdown is secret (a crewmate never has one, so seeing it on a screen gives the imposter
// away). It keeps counting but is only on screen while the player holds the "Hold to see my role"
// button (role.js sends `role-peek`), which both roles have.

const el = document.getElementById('cooldown');
let timer = null;
let endsAt = 0; // 0 = no cooldown running or finished on this phone (nothing to show)
let peeking = false;

document.addEventListener('role-peek', (e) => {
  peeking = e.detail.holding;
  render();
});

export function startCooldown(ms) {
  if (!(ms > 0)) return;
  endsAt = Date.now() + ms;
  clearInterval(timer);
  timer = setInterval(render, 250);
  render();
}

export function stopCooldown() {
  clearInterval(timer);
  timer = null;
  endsAt = 0;
  el.hidden = true;
}

function render() {
  el.hidden = !peeking || !endsAt;
  if (!endsAt) return;
  const left = endsAt - Date.now();
  if (left <= 0) {
    clearInterval(timer);
    timer = null;
    el.textContent = 'Kill ready';
    el.dataset.ready = 'yes';
    return;
  }
  el.textContent = `⏳ Next kill in ${Math.ceil(left / 1000)}s`;
  el.dataset.ready = 'no';
}
