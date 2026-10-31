// Mission (Biology): gas leak. Seen from above, the player (white dot) crosses a contaminated lab
// maze from the start to the exit (yellow dots) with the joystick. The clock starts on Start: the
// gas thickens and the walls fade out from the first second, invisible after 7 s, so the player has to
// remember the maze. 20 s to escape, otherwise "The gas got you!", play again after 5 s.
// Rules and the maze are in gas.js.

import { RULES, LAYOUT, visibility } from './gas.js';
import { loadMaze, moveRobot } from '../robotics/maze.js';
import { createJoystick } from '../shared/joystick.js';

const RETRY_DELAY_MS = 5_000;
const COLORS = {
  floor: '#0d1712',
  floorLine: 'rgba(120, 255, 170, 0.06)',
  wallFill: '#1d3a2a',
  wallEdge: '#7dff9e',
  hazard: 'rgba(255, 214, 0, 0.18)',
  fog: '110, 230, 90', // toxic green (r, g, b)
  dot: '#ffd600', // start and exit
  player: '#ffffff',
};
// Slowly drifting gas clouds: position (0..1 of the board), radius (× board width), speed.
const CLOUDS = [
  { x: 0.2, y: 0.25, r: 0.75, sx: 0.07, sy: 0.05 },
  { x: 0.8, y: 0.5, r: 0.7, sx: -0.05, sy: 0.06 },
  { x: 0.4, y: 0.85, r: 0.8, sx: 0.06, sy: -0.04 },
];

export default {
  id: 'gas-maze',
  major: 'Biology',
  title: 'Gas leak: escape the contaminated lab',

  start(container, { onDone }) {
    addStyles();
    const maze = loadMaze(LAYOUT);

    // --- Page ---------------------------------------------------------------
    container.innerHTML = `
      <div class="gm">
        <div class="gm-hud">
          <span>☣️</span>
          <div class="gm-bar"><div class="gm-bar-fill"></div></div>
          <span class="gm-time"></span>
        </div>
        <div class="gm-board">
          <canvas></canvas>
          <div class="gm-overlay"></div>
        </div>
        <div class="gm-controls"></div>
      </div>`;
    const root = container.querySelector('.gm');
    const board = root.querySelector('.gm-board');
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = root.querySelector('.gm-overlay');
    const barFill = root.querySelector('.gm-bar-fill');
    const timeText = root.querySelector('.gm-time');
    const stick = createJoystick(root.querySelector('.gm-controls'));

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let pos = { ...maze.start };
    let elapsed = 0;
    let lostAt = 0;
    let tile = 24;
    let floorLayer = null;
    let wallLayer = null;
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    stick.setEnabled(false);
    showTime(RULES.DURATION_MS);
    showReady();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'gm-overlay ready';
      overlay.innerHTML = `
        <p class="gm-title">☣️ Gas leak!</p>
        <p>The lab is contaminated. Reach the
           <b style="color:${COLORS.dot}">exit</b> in ${RULES.DURATION_MS / 1000} seconds.</p>
        <p>The gas blurs your vision: the walls fade right away, and after
           <b>${RULES.BLIND_AT_MS / 1000} s</b> you can't see them at all.</p>
        <p class="gm-tip">Memorize the maze! The clock starts when you tap Start.</p>
        <button type="button" class="gm-btn">Start</button>`;
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function startRound() {
      pos = { ...maze.start };
      elapsed = 0;
      state = 'running';
      overlay.hidden = true;
      stick.setEnabled(true);
      showTime(RULES.DURATION_MS);
    }

    function win() {
      state = 'won';
      stick.setEnabled(false);
      overlay.hidden = false;
      overlay.className = 'gm-overlay won';
      overlay.innerHTML = '<p class="gm-title">🧪 You escaped!</p>';
      onDone();
    }

    function lose(now) {
      state = 'lost';
      lostAt = now;
      stick.setEnabled(false);
      if (navigator.vibrate) navigator.vibrate(300);
      showTime(0);
      overlay.hidden = false;
      overlay.className = 'gm-overlay lost';
      overlay.innerHTML = `
        <p class="gm-title">☠️ The gas got you!</p>
        <p class="gm-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="gm-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function showTime(ms) {
      const left = Math.max(0, ms);
      const frac = left / RULES.DURATION_MS;
      barFill.style.width = `${frac * 100}%`;
      barFill.style.background = frac > 0.5 ? '#7dff9e' : frac > 0.2 ? '#ffb300' : '#ff5252';
      timeText.textContent = `${(left / 1000).toFixed(1)} s`;
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dtMs = Math.min(50, now - last); // cap: no teleport after a lag or a hidden tab
      last = now;

      if (state === 'running') {
        elapsed += dtMs;
        const v = stick.getVector();
        if (v.x || v.y) {
          const step = RULES.SPEED * (dtMs / 1000);
          pos = moveRobot(maze, pos, v.x * step, v.y * step, RULES.RADIUS);
        }
        showTime(RULES.DURATION_MS - elapsed);
        if (Math.hypot(pos.x - maze.end.x, pos.y - maze.end.y) < RULES.GOAL_DIST) win();
        else if (elapsed >= RULES.DURATION_MS) lose(now);
      }
      if (state === 'lost') {
        const left = RETRY_DELAY_MS - (now - lostAt);
        if (left <= 0) showRetry();
        else overlay.querySelector('[data-wait]').textContent = `Play again in ${Math.ceil(left / 1000)}`;
      }

      draw(now);
      frame = requestAnimationFrame(loop);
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
      floorLayer = drawFloor(maze, tile, dpr);
      wallLayer = drawWalls(maze, tile, dpr);
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const w = maze.cols * tile;
      const h = maze.rows * tile;
      // Walls are shown in full only before the first round. After a loss the gas stays until
      // Play again is tapped (elapsed goes back to 0 then).
      const vis = state === 'ready' ? 1 : visibility(elapsed);
      const gas = 1 - vis;

      ctx.drawImage(floorLayer, 0, 0, w, h);
      if (vis > 0) {
        ctx.globalAlpha = vis;
        ctx.drawImage(wallLayer, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      if (gas > 0) drawGas(ctx, w, h, gas, now);

      // Always visible, never faded: start, exit, player.
      drawDot(ctx, tile, maze.start, tile * 0.22, COLORS.dot, tile * 0.3);
      const pulse = 0.5 + 0.5 * Math.sin(now / 250);
      drawDot(ctx, tile, maze.end, tile * (0.24 + 0.06 * pulse), COLORS.dot, tile * (0.4 + 0.4 * pulse));
      drawDot(ctx, tile, pos, tile * RULES.RADIUS, COLORS.player, tile * 0.5);
    }

    // Toxic green fog: a flat tint plus a few drifting clouds, thicker as vision drops.
    function drawGas(c, w, h, amount, now) {
      const t = now / 1000;
      c.fillStyle = `rgba(${COLORS.fog}, ${0.12 * amount})`;
      c.fillRect(0, 0, w, h);
      for (const cl of CLOUDS) {
        const x = (((cl.x + cl.sx * t) % 1) + 1) % 1 * w;
        const y = (((cl.y + cl.sy * t) % 1) + 1) % 1 * h;
        const r = cl.r * w;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${COLORS.fog}, ${0.35 * amount})`);
        g.addColorStop(1, `rgba(${COLORS.fog}, 0)`);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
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

function drawDot(c, tile, p, radius, color, glow) {
  c.save();
  c.fillStyle = color;
  c.shadowColor = color;
  c.shadowBlur = glow;
  c.beginPath();
  c.arc(p.x * tile, p.y * tile, radius, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function newLayer(maze, tile, dpr) {
  const layer = document.createElement('canvas');
  layer.width = Math.round(maze.cols * tile * dpr);
  layer.height = Math.round(maze.rows * tile * dpr);
  const c = layer.getContext('2d');
  c.scale(dpr, dpr);
  return { layer, c };
}

// Lab floor: dark tiles with thin joints. Drawn once per size.
function drawFloor(maze, tile, dpr) {
  const { layer, c } = newLayer(maze, tile, dpr);
  const w = maze.cols * tile;
  const h = maze.rows * tile;
  c.fillStyle = COLORS.floor;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = COLORS.floorLine;
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 0; x <= maze.cols; x++) {
    c.moveTo(x * tile, 0);
    c.lineTo(x * tile, h);
  }
  for (let y = 0; y <= maze.rows; y++) {
    c.moveTo(0, y * tile);
    c.lineTo(w, y * tile);
  }
  c.stroke();
  return layer;
}

// Walls: lab blocks with hazard stripes and glowing edges. Drawn once per size, faded at draw time.
function drawWalls(maze, tile, dpr) {
  const { layer, c } = newLayer(maze, tile, dpr);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!maze.walls[y][x]) continue;
      c.fillStyle = COLORS.wallFill;
      c.fillRect(x * tile, y * tile, tile, tile);
      if ((x + y) % 4 === 0) {
        c.fillStyle = COLORS.hazard;
        c.fillRect(x * tile + tile * 0.3, y * tile + tile * 0.3, tile * 0.4, tile * 0.4);
      }
    }
  }
  c.save();
  c.strokeStyle = COLORS.wallEdge;
  c.lineWidth = Math.max(2, tile * 0.1);
  c.lineCap = 'round';
  c.shadowColor = COLORS.wallEdge;
  c.shadowBlur = tile * 0.4;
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
  return layer;
}

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('gas-maze-styles')) return;
  const style = document.createElement('style');
  style.id = 'gas-maze-styles';
  style.textContent = `
    .gm { display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .gm-hud { display: flex; align-items: center; gap: 10px; width: 100%; max-width: 480px; }
    .gm-bar { flex: 1; height: 12px; border-radius: 6px; background: #1b2f24; overflow: hidden; }
    .gm-bar-fill { height: 100%; width: 100%; border-radius: 6px; background: #7dff9e; }
    .gm-time { min-width: 4.5em; text-align: right; font-weight: bold; font-variant-numeric: tabular-nums; }
    .gm-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center;
                flex: 1 1 0; min-height: 0; overflow: hidden; }
    .gm-board canvas { display: block; border-radius: 10px; box-shadow: 0 0 24px rgba(125, 255, 158, 0.25); }
    .gm-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .gm-overlay[hidden] { display: none; }
    .gm-overlay.ready { background: rgba(4, 14, 8, 0.85); border-radius: 12px; }
    .gm-overlay.lost { background: rgba(4, 14, 8, 0.45); border-radius: 12px; }
    .gm-overlay p { margin: 4px 0; }
    .gm-tip { color: #ffd600; font-weight: bold; }
    .gm-title { font-size: 1.7em; font-weight: bold; }
    .gm-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .gm-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #7dff9e; color: #06210f; font-weight: bold; text-shadow: none; }
    .gm .joystick { position: relative; width: 140px; height: 140px; border-radius: 50%; touch-action: none;
                    background: radial-gradient(circle, #1d3a2a 0%, #0d1712 70%);
                    border: 2px solid rgba(125, 255, 158, 0.5); box-shadow: 0 0 18px rgba(125, 255, 158, 0.25); }
    .gm .joystick-knob { position: absolute; left: 50%; top: 50%; width: 60px; height: 60px; border-radius: 50%;
                         transform: translate(-50%, -50%);
                         background: radial-gradient(circle at 35% 35%, #c8ffd6, #3fbf6a);
                         box-shadow: 0 0 14px rgba(125, 255, 158, 0.7); }
    .gm .joystick.disabled { opacity: 0.35; filter: grayscale(1); }
  `;
  document.head.append(style);
}
