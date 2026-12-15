// K7: the host's game controls: Pause / Resume and +1 / +5 min on the clock. Shown while a game is being
// played (hidden after game over). The server checks the host code and refuses what isn't possible
// (e.g. pausing during an emergency meeting); the answer goes in the status line.

const pauseBtn = document.getElementById('pause-btn');
const pausedLine = document.getElementById('paused-line');
const controls = document.getElementById('game-controls');

let paused = false;

// socket: the host page's socket; getCode(): the host code; say(text): writes the status line.
export function initHostControl({ socket, getCode, say }) {
  const send = (event, data, done) => {
    socket.emit(event, { code: getCode(), ...data }, (res) => say(res.ok ? done : `Refused: ${res.error}`));
  };
  pauseBtn.addEventListener('click', () => {
    if (paused) send('host_resume', {}, 'Game resumed');
    else send('host_pause', {}, 'Game paused: every phone shows the pause screen');
  });
  for (const btn of document.querySelectorAll('[data-add-minutes]')) {
    const minutes = Number(btn.dataset.addMinutes);
    btn.addEventListener('click', () => send('host_add_time', { minutes }, `+${minutes} min added to the clock`));
  }
}

// game: the host_game view ({ paused, result, ... }).
export function renderHostControl({ paused: isPaused, result }) {
  paused = Boolean(isPaused);
  controls.hidden = Boolean(result);
  pausedLine.hidden = !paused || Boolean(result);
  pauseBtn.textContent = paused ? '▶ Resume game' : '⏸ Pause game';
}
