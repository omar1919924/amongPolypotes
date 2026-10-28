// The imposter's kill countdown: "⏳ Next kill in 23s", then "Kill ready".
// The server sends how many ms are left; we count down from that locally,
// so it doesn't matter if the phone's clock is wrong.

const el = document.getElementById('cooldown');
let timer = null;
let endsAt = 0;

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
  el.hidden = true;
}

function render() {
  const left = endsAt - Date.now();
  el.hidden = false;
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
