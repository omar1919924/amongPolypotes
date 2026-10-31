// A short message at the top of the screen (above everything, even a mission being played).

const toastEl = document.getElementById('toast');
let timer = null;

export function notify(text, ms = 4000) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
  clearTimeout(timer);
  timer = setTimeout(() => (toastEl.hidden = true), ms);
}
