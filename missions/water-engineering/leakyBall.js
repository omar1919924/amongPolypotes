// Mission (Water engineering): the leaky ball. A ball full of water has a hole and spins by itself,
// changing direction at random (slowly for the first 3 s). The water always sits toward the real ground, so the player turns
// the phone to keep the hole on top. No water left → "The ball is empty!", play again after 5 s;
// hold on 20 s to win. Rules and numbers are in ball.js; the phone sensor in ../shared/tilt.js.

import { RULES, createRound, update, waterHalfAngle } from './ball.js';
import { createTilt } from '../shared/tilt.js';

const RETRY_DELAY_MS = 5_000;
const BUTTON_TURN = 4.5; // rad/s with the on-screen buttons (no sensor): faster than the ball spins
const COLORS = {
  bgTop: '#0a1a33',
  bgBottom: '#06101f',
  glass: 'rgba(200, 230, 255, 0.10)',
  rim: '#9fd3ff',
  water: '#1e88e5',
  waterTop: '#64b5f6',
};

export default {
  id: 'leaky-ball',
  major: 'Water engineering',
  title: 'Leaky ball: turn the phone to keep the hole up',

  start(container, { onDone }) {
    addStyles();
    container.innerHTML = `
      <div class="lb">
        <div class="lb-hud">
          <span class="lb-label">💧 Water</span>
          <div class="lb-bar"><div class="lb-fill" data-fill></div><div class="lb-min"></div></div>
          <b data-water></b>
          <span class="lb-time" data-time-box>⏱ <span data-time></span></span>
        </div>
        <div class="lb-board">
          <canvas></canvas>
          <div class="lb-overlay"></div>
        </div>
        <p class="lb-hint" data-hint></p>
        <div class="lb-turn" data-turn hidden>
          <button type="button" class="lb-turn-btn" data-dir="1" aria-label="Move the water left">◀</button>
          <button type="button" class="lb-turn-btn" data-dir="-1" aria-label="Move the water right">▶</button>
        </div>
      </div>`;
    const board = container.querySelector('.lb-board');
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = container.querySelector('.lb-overlay');
    const el = (sel) => container.querySelector(sel);
    const tilt = createTilt();

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let round = createRound();
    let down = tilt.getDownAngle(); // smoothed: the water takes a moment to slosh around
    let lostAt = 0;
    let startedAt = 0;
    let drops = []; // leaking water: { x, y, vx, vy, born }
    let held = 0; // on-screen turn button held: 1, -1 or 0
    let geo = null;
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    showReady();
    showStats();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'lb-overlay ready';
      overlay.innerHTML = `
        <p class="lb-title">💧 The leaky ball</p>
        <p>The ball spins by itself and changes direction.<br>
           The water always falls toward the ground.</p>
        <p><b>Turn your phone</b> to keep the <b>hole on top</b>,
           or the water leaks out.</p>
        <p>Don't let the ball run dry for ${RULES.DURATION_MS / 1000} seconds.
           Hold the phone upright.</p>
        <button type="button" class="lb-btn">Start</button>`;
      overlay.querySelector('button').addEventListener('click', onStartClick);
    }

    async function onStartClick() {
      await tilt.enable(); // must come from the tap (iPhone permission)
      startRound();
    }

    function startRound() {
      // Hole on top and water at the bottom, measured from where the phone says the ground is now
      // (after a lost round the phone may still be tilted).
      down = tilt.getDownAngle();
      round = createRound(Math.random, down);
      drops = [];
      startedAt = performance.now();
      state = 'running';
      overlay.hidden = true;
      canvas.classList.remove('gray');
      showStats();
    }

    function finish(now) {
      if (round.result.outcome === 'won') {
        state = 'won';
        overlay.hidden = false;
        overlay.className = 'lb-overlay won';
        overlay.innerHTML = '<p class="lb-title">💧 Water saved!</p>';
        onDone();
        return;
      }
      state = 'lost';
      lostAt = now;
      canvas.classList.add('gray');
      if (navigator.vibrate) navigator.vibrate(300);
      overlay.hidden = false;
      overlay.className = 'lb-overlay lost';
      overlay.innerHTML = `
        <p class="lb-title">💦 The ball is empty!</p>
        <p>Too much water leaked out of the hole.</p>
        <p class="lb-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="lb-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function showStats() {
      const pct = Math.round(round.water * 100);
      const fill = el('[data-fill]');
      fill.style.width = `${pct}%`;
      fill.style.background = round.water > RULES.MIN_WATER + 0.2 ? '#42a5f5' : round.water > RULES.MIN_WATER + 0.08 ? '#ffb300' : '#ff3b30';
      el('[data-water]').textContent = `${pct}%`;
      const left = Math.max(0, RULES.DURATION_MS - round.elapsed);
      el('[data-time]').textContent = `${(left / 1000).toFixed(1)} s`;
      el('[data-time-box]').classList.toggle('low', left < 5000);
    }

    // Hint + fallback buttons when there's no sensor (laptop, plain http, permission refused).
    function showControls(now) {
      const noSensor = !tilt.hasSensor() && state !== 'ready' && now - startedAt > 800;
      el('[data-turn]').hidden = !noSensor;
      el('[data-hint]').textContent = noSensor
        ? `${tilt.problem() || 'No tilt sensor'}: hold ◀ ▶ (or ← →) to move the water`
        : tilt.isFlat()
          ? '📱 Hold the phone upright!'
          : 'Turn the phone to keep the hole ⬆ up';
    }

    // --- On-screen turn buttons (fallback) ----------------------------------
    const turnButtons = [...container.querySelectorAll('.lb-turn-btn')];
    const onTurnDown = (e) => {
      e.preventDefault();
      held = Number(e.currentTarget.dataset.dir);
    };
    const onTurnUp = () => {
      held = 0;
    };
    for (const b of turnButtons) {
      b.addEventListener('pointerdown', onTurnDown);
      b.addEventListener('pointerup', onTurnUp);
      b.addEventListener('pointerleave', onTurnUp);
      b.addEventListener('pointercancel', onTurnUp);
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(50, now - last); // cap: no jump after a lag or a hidden tab
      last = now;

      tilt.update(dt);
      if (held) tilt.turnBy(held * BUTTON_TURN * (dt / 1000));
      // The water follows "down" with a short delay (it sloshes).
      const target = tilt.getDownAngle();
      down += angleDiff(target, down) * Math.min(1, dt * 0.012);

      if (state === 'running') {
        update(round, dt, down);
        if (round.leaking > 0) spill(now, dt);
        showStats();
        if (round.result) finish(now);
      }
      if (state === 'lost') {
        const left = RETRY_DELAY_MS - (now - lostAt);
        if (left <= 0) showRetry();
        else overlay.querySelector('[data-wait]').textContent = `Play again in ${Math.ceil(left / 1000)}`;
      }
      showControls(now);

      // Leaked drops fall toward the ground
      const s = dt / 1000;
      const gx = Math.cos(down) * 900;
      const gy = Math.sin(down) * 900;
      for (const d of drops) {
        d.vx += gx * s;
        d.vy += gy * s;
        d.x += d.vx * s;
        d.y += d.vy * s;
      }
      drops = drops.filter((d) => now - d.born < 1200);

      draw(now);
      frame = requestAnimationFrame(loop);
    }

    // New drops shooting out of the hole, more when it leaks faster.
    function spill(now, dt) {
      const { cx, cy, r } = geo;
      const count = Math.min(6, Math.ceil(round.leaking * 40 * (dt / 16)));
      const a = round.holeAngle;
      for (let i = 0; i < count; i++) {
        const speed = 120 + Math.random() * 120 * Math.sqrt(round.leaking * 4);
        const spread = (Math.random() - 0.5) * 0.5;
        drops.push({
          x: cx + Math.cos(a) * r,
          y: cy + Math.sin(a) * r,
          vx: Math.cos(a + spread) * speed,
          vy: Math.sin(a + spread) * speed,
          born: now,
        });
      }
    }

    // --- Size ---------------------------------------------------------------
    function resize() {
      const w = board.clientWidth || 320; // the board fills the screen
      const h = board.clientHeight || Math.round(w * 1.1);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      geo = { w, h, cx: w / 2, cy: h / 2, r: Math.min(w, h) * 0.34 };
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const { w, h, cx, cy, r } = geo;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, COLORS.bgTop);
      bg.addColorStop(1, COLORS.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Glass ball
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.glass;
      ctx.fill();
      ctx.clip();
      drawWater(now);
      drawSpinMarks();
      ctx.restore();

      // Rim, then the hole on it
      ctx.strokeStyle = COLORS.rim;
      ctx.lineWidth = 5;
      ctx.shadowColor = 'rgba(100, 180, 255, 0.6)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      drawHole(now);

      // Shine on the glass
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.4, cy - r * 0.45, r * 0.22, r * 0.1, -0.7, 0, Math.PI * 2);
      ctx.fill();

      // Leaked drops
      ctx.fillStyle = COLORS.waterTop;
      for (const d of drops) {
        ctx.globalAlpha = 1 - (now - d.born) / 1200;
        ctx.beginPath();
        ctx.arc(d.x, d.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // The water fills the side of the ball toward "down", up to a wavy flat surface.
    function drawWater(now) {
      const { cx, cy, r } = geo;
      const theta = waterHalfAngle(round.water);
      const level = r * Math.cos(theta); // distance from the center to the surface, along "down"
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(down - Math.PI / 2); // now +y points down (toward the ground)
      const grad = ctx.createLinearGradient(0, level, 0, r);
      grad.addColorStop(0, COLORS.waterTop);
      grad.addColorStop(1, COLORS.water);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-r * 1.2, r * 1.2);
      for (let x = -r * 1.2; x <= r * 1.2; x += 6) {
        const wave = Math.sin(x / 14 + now / 180) * 3 + Math.sin(x / 31 - now / 260) * 2;
        ctx.lineTo(x, level + wave);
      }
      ctx.lineTo(r * 1.2, r * 1.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Marks that turn with the ball, so its spin is easy to see.
    function drawSpinMarks() {
      const { cx, cy, r } = geo;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 3;
      for (let k = 1; k < 6; k++) {
        const a = round.holeAngle + (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
        ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
        ctx.stroke();
      }
    }

    // The hole: a dark gap in the rim with a pulsing ring, red while it leaks.
    function drawHole(now) {
      const { cx, cy, r } = geo;
      const a = round.holeAngle;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const leaking = round.leaking > 0 && state === 'running';
      ctx.fillStyle = '#02060d';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = leaking ? '#ff3b30' : '#ffd54f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r * (0.14 + 0.03 * Math.sin(now / 120)), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      for (const b of turnButtons) {
        b.removeEventListener('pointerdown', onTurnDown);
        b.removeEventListener('pointerup', onTurnUp);
        b.removeEventListener('pointerleave', onTurnUp);
        b.removeEventListener('pointercancel', onTurnUp);
      }
      tilt.destroy();
      container.replaceChildren();
    };
  },
};

// Signed difference a − b, in −π..π.
function angleDiff(a, b) {
  return ((((a - b) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('leaky-ball-styles')) return;
  const style = document.createElement('style');
  style.id = 'leaky-ball-styles';
  style.textContent = `
    .lb { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .lb-hud { width: 100%; max-width: 480px; display: grid; grid-template-columns: auto 1fr auto auto;
              gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
    .lb-bar { position: relative; height: 12px; border-radius: 6px; background: #1b2a3f; overflow: hidden; }
    .lb-fill { height: 100%; border-radius: 6px; transition: background 0.25s; }
    .lb-min { position: absolute; top: 0; bottom: 0; left: ${RULES.MIN_WATER * 100}%; width: 2px; background: #ff5252; }
    .lb-time { font-weight: bold; white-space: nowrap; }
    .lb-time.low { color: #ff5252; }
    .lb-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center; flex: 1 1 0; min-height: 0; overflow: hidden; }
    .lb-board canvas { display: block; border-radius: 12px; touch-action: none;
                       box-shadow: 0 0 24px rgba(66, 165, 245, 0.25); transition: filter 0.4s; }
    .lb-board canvas.gray { filter: grayscale(1) brightness(0.55); }
    .lb-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .lb-overlay[hidden] { display: none; }
    .lb-overlay.ready { background: rgba(4, 10, 22, 0.8); border-radius: 12px; }
    .lb-overlay p { margin: 4px 0; }
    .lb-title { font-size: 1.7em; font-weight: bold; }
    .lb-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .lb-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #42a5f5; color: #03182c; font-weight: bold; text-shadow: none; }
    .lb-hint { margin: 0; font-weight: bold; color: #9fd3ff; text-align: center; }
    .lb-turn { display: flex; gap: 16px; }
    .lb-turn[hidden] { display: none; }
    .lb-turn-btn { font-size: 2em; width: 3em; height: 2em; border-radius: 12px; border: 2px solid #23476e;
                   background: #0e2240; color: #e6f1ff; touch-action: none; }
  `;
  document.head.append(style);
}
