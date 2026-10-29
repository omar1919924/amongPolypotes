// Mission (Robotics): drive the robot through the maze to its charging station with the joystick.
// Each round lasts 18 s, starting at the first joystick move. Too slow → 10 s timeout (map grayed
// out, joystick locked, "Timeout X"), then the player can restart. Repeats until they win.

import { loadMaze, moveRobot } from './maze.js';
import { createJoystick } from '../shared/joystick.js';

const ROUND_MS = 18_000;
const TIMEOUT_MS = 10_000;
const SPEED = 4; // tiles per second at full joystick
const RADIUS = 0.3; // robot size, in tiles (corridors are 1 tile wide)
const TRAIL_LENGTH = 30;

const COLORS = {
  bgTop: '#0a1628',
  bgBottom: '#10264a',
  dots: 'rgba(90, 170, 255, 0.18)',
  wallFill: '#0f2a4d',
  wallEdge: '#38e8ff',
  start: '#9c7bff',
  end: '#3dff9a',
  trail: '56, 232, 255',
};

export default {
  id: 'robot-maze',
  major: 'Robotics',
  title: 'Guide the robot to its charging station',

  start(container, { onDone }) {
    addStyles();
    const maze = loadMaze();

    // --- Page ---------------------------------------------------------------
    container.innerHTML = `
      <div class="rm">
        <div class="rm-hud">
          <div class="rm-bar"><div class="rm-bar-fill"></div></div>
          <span class="rm-time">${(ROUND_MS / 1000).toFixed(1)} s</span>
        </div>
        <div class="rm-board">
          <canvas></canvas>
          <div class="rm-hint">Move the joystick to start · ${ROUND_MS / 1000} s</div>
          <div class="rm-overlay" hidden></div>
        </div>
        <div class="rm-controls"></div>
      </div>`;
    const root = container.querySelector('.rm');
    const board = root.querySelector('.rm-board');
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const hint = root.querySelector('.rm-hint');
    const overlay = root.querySelector('.rm-overlay');
    const barFill = root.querySelector('.rm-bar-fill');
    const timeText = root.querySelector('.rm-time');
    const stick = createJoystick(root.querySelector('.rm-controls'));

    // --- State --------------------------------------------------------------
    // 'ready' (waiting for the first move) → 'running' → 'won', or → 'timeout' → 'retry' → 'ready'
    let state = 'ready';
    let pos = { ...maze.start };
    let heading = Math.PI / 2; // facing down, toward the first corridor
    let trail = [];
    let roundStart = 0;
    let timeoutStart = 0;
    let tile = 24;
    let staticLayer = null;
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    function resetRound() {
      pos = { ...maze.start };
      heading = Math.PI / 2;
      trail = [];
      state = 'ready';
      canvas.classList.remove('gray');
      overlay.hidden = true;
      hint.hidden = false;
      stick.setEnabled(true);
      showTime(ROUND_MS);
    }

    function startTimeout(now) {
      state = 'timeout';
      timeoutStart = now;
      stick.setEnabled(false);
      canvas.classList.add('gray');
      showTime(0);
      overlay.hidden = false;
      overlay.className = 'rm-overlay timeout';
    }

    function showRetry() {
      state = 'retry';
      overlay.className = 'rm-overlay retry';
      overlay.innerHTML = `<p>Time's up!</p><button type="button" class="rm-btn">Restart</button>`;
      overlay.querySelector('button').addEventListener('click', resetRound);
    }

    function win() {
      state = 'won';
      stick.setEnabled(false);
      overlay.hidden = false;
      overlay.className = 'rm-overlay won';
      overlay.innerHTML = '<p>🔋 Robot docked!</p>';
      onDone();
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000); // cap: no teleport after a lag or a hidden tab
      last = now;
      const v = stick.getVector();

      if (state === 'ready' && (v.x || v.y)) {
        state = 'running';
        roundStart = now;
        hint.hidden = true;
      }

      if (state === 'running') {
        if (v.x || v.y) {
          pos = moveRobot(maze, pos, v.x * SPEED * dt, v.y * SPEED * dt, RADIUS);
          heading = turnToward(heading, Math.atan2(v.y, v.x), dt * 12);
          trail.push({ ...pos });
          if (trail.length > TRAIL_LENGTH) trail.shift();
        }
        const left = ROUND_MS - (now - roundStart);
        showTime(left);
        if (Math.hypot(pos.x - maze.end.x, pos.y - maze.end.y) < 0.35) win();
        else if (left <= 0) startTimeout(now);
      }

      if (state === 'timeout') {
        const left = TIMEOUT_MS - (now - timeoutStart);
        if (left <= 0) showRetry();
        else overlay.textContent = `Timeout ${Math.ceil(left / 1000)}`;
      }

      draw(now);
      frame = requestAnimationFrame(loop);
    }

    function showTime(ms) {
      const left = Math.max(0, ms);
      const frac = left / ROUND_MS;
      barFill.style.width = `${frac * 100}%`;
      barFill.style.background = frac > 0.5 ? '#3dff9a' : frac > 0.2 ? '#ffb300' : '#ff5252';
      timeText.textContent = `${(left / 1000).toFixed(1)} s`;
    }

    // --- Size ---------------------------------------------------------------
    function resize() {
      const availW = board.clientWidth || 320;
      const availH = board.clientHeight || Math.max(200, window.innerHeight - 300); // the board fills the space between HUD and joystick
      tile = Math.max(12, Math.floor(Math.min(availW / maze.cols, availH / maze.rows)));
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${maze.cols * tile}px`;
      canvas.style.height = `${maze.rows * tile}px`;
      canvas.width = Math.round(maze.cols * tile * dpr);
      canvas.height = Math.round(maze.rows * tile * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      staticLayer = drawStatic(maze, tile, dpr);
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const w = maze.cols * tile;
      const h = maze.rows * tile;
      ctx.clearRect(0, 0, w, h);
      if (staticLayer) ctx.drawImage(staticLayer, 0, 0, w, h);
      drawStation(ctx, maze.end, tile, now);
      drawTrail(ctx, trail, tile);
      drawRobot(ctx, pos, heading, tile, now);
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      stick.destroy();
      container.replaceChildren();
    };
  },
};

// Turn smoothly toward `target` (radians), at most `maxStep`.
function turnToward(angle, target, maxStep) {
  let diff = target - angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return angle + Math.max(-maxStep, Math.min(maxStep, diff));
}

// The parts that never move (background, walls, start pad), drawn once per size.
function drawStatic(maze, tile, dpr) {
  const layer = document.createElement('canvas');
  layer.width = Math.round(maze.cols * tile * dpr);
  layer.height = Math.round(maze.rows * tile * dpr);
  const c = layer.getContext('2d');
  c.scale(dpr, dpr);
  const w = maze.cols * tile;
  const h = maze.rows * tile;

  // Blueprint background with a dot grid.
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, COLORS.bgTop);
  bg.addColorStop(1, COLORS.bgBottom);
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.fillStyle = COLORS.dots;
  for (let y = 0; y <= maze.rows; y++) {
    for (let x = 0; x <= maze.cols; x++) {
      c.beginPath();
      c.arc(x * tile, y * tile, Math.max(1, tile * 0.05), 0, Math.PI * 2);
      c.fill();
    }
  }

  // Wall blocks, with a small "chip" pin pattern.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!maze.walls[y][x]) continue;
      c.fillStyle = COLORS.wallFill;
      c.fillRect(x * tile, y * tile, tile, tile);
      if ((x + y) % 3 === 0) {
        c.fillStyle = 'rgba(56, 232, 255, 0.12)';
        c.fillRect(x * tile + tile * 0.35, y * tile + tile * 0.35, tile * 0.3, tile * 0.3);
      }
    }
  }

  // Glowing edges where a wall meets the floor.
  c.save();
  c.strokeStyle = COLORS.wallEdge;
  c.lineWidth = Math.max(2, tile * 0.1);
  c.lineCap = 'round';
  c.shadowColor = COLORS.wallEdge;
  c.shadowBlur = tile * 0.45;
  c.beginPath();
  const floor = (x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows && !maze.walls[y][x];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!maze.walls[y][x]) continue;
      const X = x * tile;
      const Y = y * tile;
      if (floor(x, y - 1)) { c.moveTo(X, Y); c.lineTo(X + tile, Y); }
      if (floor(x, y + 1)) { c.moveTo(X, Y + tile); c.lineTo(X + tile, Y + tile); }
      if (floor(x - 1, y)) { c.moveTo(X, Y); c.lineTo(X, Y + tile); }
      if (floor(x + 1, y)) { c.moveTo(X + tile, Y); c.lineTo(X + tile, Y + tile); }
    }
  }
  c.stroke();
  c.restore();

  // Start pad.
  const s = maze.start;
  c.save();
  c.strokeStyle = COLORS.start;
  c.lineWidth = Math.max(1.5, tile * 0.06);
  c.setLineDash([tile * 0.12, tile * 0.08]);
  c.shadowColor = COLORS.start;
  c.shadowBlur = tile * 0.3;
  c.strokeRect((s.x - 0.42) * tile, (s.y - 0.42) * tile, tile * 0.84, tile * 0.84);
  c.restore();

  return layer;
}

// The charging station (goal): a pulsing green pad with a lightning bolt.
function drawStation(c, end, tile, now) {
  const pulse = 0.5 + 0.5 * Math.sin(now / 250);
  const x = end.x * tile;
  const y = end.y * tile;
  c.save();
  c.shadowColor = COLORS.end;
  c.shadowBlur = tile * (0.4 + 0.5 * pulse);
  c.strokeStyle = COLORS.end;
  c.lineWidth = Math.max(2, tile * 0.08);
  c.beginPath();
  c.arc(x, y, tile * 0.38, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = `rgba(61, 255, 154, ${0.15 + 0.2 * pulse})`;
  c.fill();
  // Lightning bolt
  c.fillStyle = COLORS.end;
  const k = tile * 0.24;
  c.beginPath();
  c.moveTo(x + 0.15 * k, y - 1 * k);
  c.lineTo(x - 0.5 * k, y + 0.1 * k);
  c.lineTo(x - 0.02 * k, y + 0.1 * k);
  c.lineTo(x - 0.15 * k, y + 1 * k);
  c.lineTo(x + 0.5 * k, y - 0.15 * k);
  c.lineTo(x + 0.02 * k, y - 0.15 * k);
  c.closePath();
  c.fill();
  c.restore();
}

function drawTrail(c, trail, tile) {
  trail.forEach((p, i) => {
    const a = (i + 1) / trail.length;
    c.fillStyle = `rgba(${COLORS.trail}, ${a * 0.35})`;
    c.beginPath();
    c.arc(p.x * tile, p.y * tile, tile * 0.08 * a + 1, 0, Math.PI * 2);
    c.fill();
  });
}

// Top view of the robot, facing +x before rotation.
function drawRobot(c, pos, heading, tile, now) {
  const s = tile * RADIUS * 2; // diameter in pixels
  c.save();
  c.translate(pos.x * tile, pos.y * tile);
  c.rotate(heading);

  // Wheels
  c.fillStyle = '#1c262b';
  roundRect(c, -s * 0.38, -s * 0.56, s * 0.76, s * 0.2, s * 0.08);
  c.fill();
  roundRect(c, -s * 0.38, s * 0.36, s * 0.76, s * 0.2, s * 0.08);
  c.fill();

  // Body
  c.shadowColor = 'rgba(0, 0, 0, 0.5)';
  c.shadowBlur = tile * 0.2;
  c.fillStyle = '#eef3f6';
  roundRect(c, -s * 0.48, -s * 0.4, s * 0.92, s * 0.8, s * 0.22);
  c.fill();
  c.shadowBlur = 0;

  // Orange stripe
  c.fillStyle = '#ff8f00';
  c.fillRect(-s * 0.3, -s * 0.4, s * 0.12, s * 0.8);

  // Visor (front), glowing
  c.save();
  c.shadowColor = '#00e5ff';
  c.shadowBlur = tile * 0.35;
  c.fillStyle = '#00e5ff';
  roundRect(c, s * 0.18, -s * 0.26, s * 0.18, s * 0.52, s * 0.08);
  c.fill();
  c.restore();

  // Antenna light, blinking
  const on = Math.floor(now / 400) % 2 === 0;
  c.fillStyle = on ? '#ff1744' : '#7a1020';
  c.beginPath();
  c.arc(-s * 0.08, 0, s * 0.09, 0, Math.PI * 2);
  c.fill();

  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('robot-maze-styles')) return;
  const style = document.createElement('style');
  style.id = 'robot-maze-styles';
  style.textContent = `
    .rm { display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .rm-hud { display: flex; align-items: center; gap: 10px; width: 100%; max-width: 480px; }
    .rm-bar { flex: 1; height: 12px; border-radius: 6px; background: #1b2a3f; overflow: hidden; }
    .rm-bar-fill { height: 100%; width: 100%; border-radius: 6px; background: #3dff9a; }
    .rm-time { min-width: 4.5em; text-align: right; font-weight: bold; font-variant-numeric: tabular-nums; }
    .rm-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center; flex: 1 1 0; min-height: 0; overflow: hidden; }
    .rm-board canvas { display: block; border-radius: 10px; box-shadow: 0 0 24px rgba(56, 232, 255, 0.25);
                       transition: filter 0.4s; }
    .rm-board canvas.gray { filter: grayscale(1) brightness(0.6); }
    .rm-hint { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); pointer-events: none;
               padding: 4px 12px; border-radius: 12px; background: rgba(0, 0, 0, 0.6); color: #fff;
               font-size: 0.9em; white-space: nowrap; }
    .rm-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 12px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .rm-overlay[hidden] { display: none; }
    .rm-overlay.timeout { font-size: 2.6em; font-weight: bold; }
    .rm-overlay.retry p, .rm-overlay.won p { font-size: 1.8em; font-weight: bold; margin: 0; }
    .rm-btn { font-size: 1.2em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #38e8ff; color: #04202c; font-weight: bold; }
    .joystick { position: relative; width: 140px; height: 140px; border-radius: 50%; touch-action: none;
                background: radial-gradient(circle, #1b2f4d 0%, #0d1a2e 70%);
                border: 2px solid rgba(56, 232, 255, 0.5); box-shadow: 0 0 18px rgba(56, 232, 255, 0.25); }
    .joystick-knob { position: absolute; left: 50%; top: 50%; width: 60px; height: 60px; border-radius: 50%;
                     transform: translate(-50%, -50%);
                     background: radial-gradient(circle at 35% 35%, #8af5ff, #18a7c9);
                     box-shadow: 0 0 14px rgba(56, 232, 255, 0.7); }
    .joystick.disabled { opacity: 0.35; filter: grayscale(1); }
  `;
  document.head.append(style);
}
