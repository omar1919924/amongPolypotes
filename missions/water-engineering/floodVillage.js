// Mission (Water engineering): flood. Rain falls on a small village seen from above and runs
// downhill toward the houses. Tap or drag to dig canals (water follows them to the river) or build
// dikes (water goes around them). Hold on for 20 s; 2 houses flooded → "The village is flooded!",
// play again after 5 s. Rules, map and numbers are in flood.js.

import {
  RULES, COLS, ROWS, KIND, createRound, update, dig, build, index, floodedCount,
} from './flood.js';

const RETRY_DELAY_MS = 5_000;
const COLORS = {
  low: [86, 150, 62], // grass, height 1
  high: [168, 150, 104], // hilltop, height 9
  canal: '#5b3b22',
  canalEdge: '#3b2514',
  dike: '#8d7b68',
  dikeTop: '#b7a58f',
  river: '#1e6fd9',
  water: '30, 120, 230',
  wall: '#f3e5c8',
  roof: '#c0392b',
  roofDark: '#6b1d16',
};

export default {
  id: 'flood',
  major: 'Water engineering',
  title: 'Flood: steer the rain away from the village',

  start(container, { onDone }) {
    addStyles();
    const houseCount = createRound().houses.length;
    container.innerHTML = `
      <div class="fl">
        <div class="fl-hud">
          <span>🏠 Dry <b data-dry></b> / ${houseCount}</span>
          <span class="fl-time" data-time-box>⏱ <span data-time></span></span>
        </div>
        <div class="fl-board">
          <canvas></canvas>
          <div class="fl-overlay"></div>
        </div>
        <div class="fl-tools">
          <button type="button" class="fl-tool selected" data-tool="canal">⛏️ Canal <b data-left="canal"></b></button>
          <button type="button" class="fl-tool" data-tool="dike">🧱 Dike <b data-left="dike"></b></button>
        </div>
      </div>`;
    const board = container.querySelector('.fl-board');
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = container.querySelector('.fl-overlay');
    const el = (sel) => container.querySelector(sel);

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let round = createRound();
    let tool = 'canal';
    let lostAt = 0;
    let shakeUntil = 0;
    let painting = null; // pointerId while the finger is down on the board
    let effects = []; // splashes: { x, y, color, born }
    let drops = []; // rain streaks: { x, y, speed, len }
    let geo = null;
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    showReady();
    showStats();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'fl-overlay ready';
      overlay.innerHTML = `
        <p class="fl-title">🌧️ Flood!</p>
        <p>Rain falls on the hills and runs down to the village.</p>
        <p><b>⛏️ Canals</b>: water drops in and follows them, send it to the <b class="blue">river</b>.<br>
           <b>🧱 Dikes</b>: water goes around them.</p>
        <p>Tap or drag on the map. Hold on <b>${RULES.DURATION_MS / 1000} seconds</b>:
           if ${RULES.MAX_FLOODED} houses are flooded, you lose.</p>
        <button type="button" class="fl-btn">Start</button>`;
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function startRound() {
      round = createRound();
      effects = [];
      state = 'running';
      overlay.hidden = true;
      canvas.classList.remove('gray');
      showStats();
    }

    function finish(now) {
      if (round.result.outcome === 'won') {
        state = 'won';
        overlay.hidden = false;
        overlay.className = 'fl-overlay won';
        overlay.innerHTML = '<p class="fl-title">🏘️ Village saved!</p>';
        onDone();
        return;
      }
      state = 'lost';
      lostAt = now;
      canvas.classList.add('gray');
      if (navigator.vibrate) navigator.vibrate(300);
      overlay.hidden = false;
      overlay.className = 'fl-overlay lost';
      overlay.innerHTML = `
        <p class="fl-title">🌊 The village is flooded!</p>
        <p>${RULES.MAX_FLOODED} houses are under water.</p>
        <p class="fl-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="fl-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function showStats() {
      el('[data-dry]').textContent = round.houses.length - floodedCount(round);
      const left = Math.max(0, RULES.DURATION_MS - round.elapsed);
      el('[data-time]').textContent = `${(left / 1000).toFixed(1)} s`;
      el('[data-time-box]').classList.toggle('low', left < 5000);
      el('[data-left="canal"]').textContent = round.canalsLeft;
      el('[data-left="dike"]').textContent = round.dikesLeft;
      el('[data-tool="canal"]').classList.toggle('empty', round.canalsLeft <= 0);
      el('[data-tool="dike"]').classList.toggle('empty', round.dikesLeft <= 0);
    }

    // --- Tools & input ------------------------------------------------------
    function selectTool(name) {
      tool = name;
      for (const b of container.querySelectorAll('.fl-tool')) b.classList.toggle('selected', b.dataset.tool === name);
    }
    const toolButtons = [...container.querySelectorAll('.fl-tool')];
    const onToolClick = (e) => selectTool(e.currentTarget.dataset.tool);
    for (const b of toolButtons) b.addEventListener('click', onToolClick);

    function applyAt(e) {
      const rect = canvas.getBoundingClientRect();
      const col = Math.floor((e.clientX - rect.left) / geo.cell);
      const row = Math.floor((e.clientY - rect.top) / geo.cell);
      if (index(col, row) < 0) return;
      const done = tool === 'canal' ? dig(round, col, row) : build(round, col, row);
      if (!done) return;
      const x = (col + 0.5) * geo.cell;
      const y = (row + 0.5) * geo.cell;
      effects.push({ x, y, color: tool === 'canal' ? '#c8a27a' : '#e0d6c8', born: performance.now() });
      if (navigator.vibrate) navigator.vibrate(15);
      showStats();
    }
    function onPointerDown(e) {
      if (state !== 'running') return;
      e.preventDefault();
      painting = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      applyAt(e);
    }
    function onPointerMove(e) {
      if (e.pointerId === painting && state === 'running') applyAt(e);
    }
    function onPointerUp(e) {
      if (e.pointerId === painting) painting = null;
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(50, now - last); // cap: no jump after a lag or a hidden tab
      last = now;

      if (state === 'running') {
        for (const ev of update(round, dt)) {
          if (ev.type === 'houseFlooded') {
            shakeUntil = now + 350;
            if (navigator.vibrate) navigator.vibrate(150);
          }
        }
        showStats();
        if (round.result) finish(now);
      }
      if (state === 'lost') {
        const left = RETRY_DELAY_MS - (now - lostAt);
        if (left <= 0) showRetry();
        else overlay.querySelector('[data-wait]').textContent = `Play again in ${Math.ceil(left / 1000)}`;
      }

      moveRain(dt);
      draw(now);
      frame = requestAnimationFrame(loop);
    }

    // --- Size ---------------------------------------------------------------
    function resize() {
      const availW = board.clientWidth || 320; // the board fills the space between HUD and tool bar
      const availH = board.clientHeight || Math.max(300, window.innerHeight - 230);
      const cell = Math.floor(Math.min(availW / COLS, availH / ROWS));
      const w = cell * COLS;
      const h = cell * ROWS;
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      geo = { w, h, cell };
      drops = Array.from({ length: 70 }, () => newDrop(Math.random() * h));
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    function newDrop(y) {
      return { x: Math.random() * geo.w, y, speed: 500 + Math.random() * 300, len: 8 + Math.random() * 10 };
    }
    function moveRain(dt) {
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        d.y += d.speed * (dt / 1000);
        d.x -= d.speed * 0.15 * (dt / 1000); // a bit of wind
        if (d.y > geo.h || d.x < 0) drops[i] = newDrop(-d.len);
      }
    }

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const { w, h, cell } = geo;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      if (now < shakeUntil) ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);

      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) drawCell(col, row, now);
      }
      // Water on top of the ground
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const i = row * COLS + col;
          const depth = round.water[i];
          if (depth < 0.02 || round.kinds[i] === KIND.RIVER) continue;
          ctx.fillStyle = `rgba(${COLORS.water}, ${Math.min(0.85, 0.25 + depth * 1.4)})`;
          ctx.fillRect(col * cell, row * cell, cell, cell);
        }
      }
      for (const house of round.houses) drawHouse(house);

      // Splashes when digging / building
      effects = effects.filter((f) => now - f.born < 400);
      for (const f of effects) {
        const t = (now - f.born) / 400;
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y, cell * (0.3 + t * 0.5), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Stormy tint + rain
      ctx.fillStyle = 'rgba(20, 30, 60, 0.18)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(200, 225, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const d of drops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.len * 0.15, d.y - d.len);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawCell(col, row, now) {
      const { cell } = geo;
      const i = row * COLS + col;
      const x = col * cell;
      const y = row * cell;
      const kind = round.kinds[i];

      if (kind === KIND.RIVER) {
        ctx.fillStyle = COLORS.river;
        ctx.fillRect(x, y, cell, cell);
        // Ripples flowing down the river
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 2;
        const off = ((now / 25) + row * cell) % (cell * 2);
        ctx.beginPath();
        ctx.moveTo(x + cell * 0.3, y + (off % cell));
        ctx.lineTo(x + cell * 0.3, y + (off % cell) + cell * 0.3);
        ctx.moveTo(x + cell * 0.7, y + ((off + cell * 0.5) % cell));
        ctx.lineTo(x + cell * 0.7, y + ((off + cell * 0.5) % cell) + cell * 0.3);
        ctx.stroke();
        return;
      }

      // Ground, lighter and browner the higher it is
      const k = Math.max(0, Math.min(1, (round.ground[i] - 1) / 8));
      const [r, g, b] = COLORS.low.map((v, n) => Math.round(v + (COLORS.high[n] - v) * k));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x, y, cell, cell);
      // Slope: a dark line where the next cell down is lower
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      const below = index(col, row + 1);
      if (below >= 0 && round.ground[below] < round.ground[i]) ctx.fillRect(x, y + cell - 2, cell, 2);
      const right = index(col + 1, row);
      if (right >= 0 && round.kinds[right] !== KIND.RIVER && round.ground[right] < round.ground[i]) {
        ctx.fillRect(x + cell - 2, y, 2, cell);
      }
      const left = index(col - 1, row);
      if (left >= 0 && round.ground[left] < round.ground[i]) ctx.fillRect(x, y, 2, cell);

      if (kind === KIND.CANAL) {
        ctx.fillStyle = COLORS.canalEdge;
        ctx.fillRect(x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.84);
        ctx.fillStyle = COLORS.canal;
        ctx.fillRect(x + cell * 0.16, y + cell * 0.16, cell * 0.68, cell * 0.68);
      } else if (kind === KIND.DIKE) {
        ctx.fillStyle = COLORS.dike;
        ctx.fillRect(x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88);
        ctx.fillStyle = COLORS.dikeTop;
        ctx.fillRect(x + cell * 0.14, y + cell * 0.1, cell * 0.72, cell * 0.36);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88);
      }
    }

    // A house from above: walls, a two-sided roof and its flood meter.
    function drawHouse(house) {
      const { cell } = geo;
      const x = house.col * cell;
      const y = house.row * cell;
      const m = cell * 0.14;
      ctx.save();
      ctx.fillStyle = COLORS.wall;
      ctx.fillRect(x + m, y + m, cell - 2 * m, cell - 2 * m);
      ctx.fillStyle = house.flooded ? COLORS.roofDark : COLORS.roof;
      ctx.fillRect(x + m * 1.4, y + m * 1.4, cell - 2.8 * m, cell - 2.8 * m);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(x + m * 1.4, y + cell / 2 - 1, cell - 2.8 * m, 2); // roof ridge
      if (house.flooded) {
        ctx.fillStyle = `rgba(${COLORS.water}, 0.6)`;
        ctx.fillRect(x, y, cell, cell);
        ctx.font = `${Math.round(cell * 0.5)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🆘', x + cell / 2, y + cell / 2);
      } else if (house.level > 0) {
        const bw = cell - 2 * m;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.fillRect(x + m, y + 1, bw, 5);
        ctx.fillStyle = house.level > 0.6 ? '#ff3b30' : house.level > 0.3 ? '#ffb300' : '#4fc3f7';
        ctx.fillRect(x + m, y + 1, bw * house.level, 5);
      }
      ctx.restore();
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      for (const b of toolButtons) b.removeEventListener('click', onToolClick);
      container.replaceChildren();
    };
  },
};

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('flood-styles')) return;
  const style = document.createElement('style');
  style.id = 'flood-styles';
  style.textContent = `
    .fl { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .fl-hud { width: 100%; max-width: 480px; display: flex; justify-content: space-between;
              font-weight: bold; font-variant-numeric: tabular-nums; }
    .fl-time.low { color: #ff5252; }
    .fl-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center; flex: 1 1 0; min-height: 0; overflow: hidden; }
    .fl-board canvas { display: block; border-radius: 10px; touch-action: none;
                       box-shadow: 0 0 24px rgba(30, 120, 230, 0.3); transition: filter 0.4s; }
    .fl-board canvas.gray { filter: grayscale(1) brightness(0.55); }
    .fl-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .fl-overlay[hidden] { display: none; }
    .fl-overlay.ready { background: rgba(6, 14, 30, 0.8); border-radius: 10px; }
    .fl-overlay p { margin: 4px 0; }
    .fl-overlay .blue { color: #6ab8ff; }
    .fl-title { font-size: 1.7em; font-weight: bold; }
    .fl-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .fl-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #4fa8ff; color: #041a33; font-weight: bold; text-shadow: none; }
    .fl-tools { display: flex; gap: 10px; width: 100%; max-width: 480px; }
    .fl-tool { flex: 1; font-size: 1.05em; padding: 0.7em 0.5em; border-radius: 10px;
               border: 2px solid #23476e; background: #0e2240; color: #e6f1ff; }
    .fl-tool.selected { border-color: #4fa8ff; background: #17406e; box-shadow: 0 0 12px rgba(79, 168, 255, 0.5); }
    .fl-tool.empty { opacity: 0.45; }
  `;
  document.head.append(style);
}
