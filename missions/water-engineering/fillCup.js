// Mission (Water engineering): fill the cup. A bottle at the top pours water while it moves left
// and right by itself; the player drags the cup along the bottom to catch the drops. Full cup →
// win; 20 s run out → "Time's up!", play again after 5 s. Rules and numbers are in pour.js.

import { RULES, createRound, update, setCup } from './pour.js';

const RETRY_DELAY_MS = 5_000;
const SPLASH_MS = 350;
const COLORS = {
  bgTop: '#0b1a2e',
  bgBottom: '#13304f',
  floor: '#1f3b5a',
  water: '#4fc3f7',
  waterDeep: '#0288d1',
  glass: 'rgba(220, 240, 255, 0.85)',
  bottle: 'rgba(160, 220, 255, 0.55)',
  cap: '#26a69a',
};
const KEYS = { left: ['ArrowLeft', 'a', 'q'], right: ['ArrowRight', 'd'] };

export default {
  id: 'fill-cup',
  major: 'Water engineering',
  title: 'Fill the cup: catch the water',

  start(container, { onDone }) {
    addStyles();
    container.innerHTML = `
      <div class="fc">
        <div class="fc-hud">
          <span>💧</span>
          <div class="fc-bar"><div class="fc-fill" data-fill></div></div>
          <b data-pct></b>
          <span class="fc-time" data-time-box>⏱ <span data-time></span></span>
        </div>
        <div class="fc-board">
          <canvas></canvas>
          <div class="fc-overlay"></div>
        </div>
        <div class="fc-hint">Drag left / right to move the cup</div>
      </div>`;
    const root = container.querySelector('.fc');
    const board = root.querySelector('.fc-board');
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = root.querySelector('.fc-overlay');
    const el = (sel) => root.querySelector(sel);

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let round = createRound();
    let splashes = []; // { x, y, inCup, born }
    let lostAt = 0;
    let w = 320;
    let h = 400;
    const keysHeld = new Set();
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    showReady();
    showStats();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'fc-overlay ready';
      overlay.innerHTML = `
        <p class="fc-title">💧 Fill the cup</p>
        <p>Someone is pouring water with a shaky hand!</p>
        <p><b>Drag</b> the cup left and right to catch the water.</p>
        <p>Fill it before the ${RULES.DURATION_MS / 1000} seconds run out.</p>
        <p class="fc-tip">Tip: aim where the water lands, not at the bottle.</p>
        <button type="button" class="fc-btn">Start</button>`;
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function startRound() {
      round = createRound();
      splashes = [];
      state = 'running';
      overlay.hidden = true;
      canvas.classList.remove('gray');
      showStats();
    }

    function finish(now) {
      if (round.result.outcome === 'won') {
        state = 'won';
        overlay.hidden = false;
        overlay.className = 'fc-overlay won';
        overlay.innerHTML = '<p class="fc-title">💧 Cup full!</p>';
        onDone();
        return;
      }
      state = 'lost';
      lostAt = now;
      canvas.classList.add('gray');
      if (navigator.vibrate) navigator.vibrate(300);
      overlay.hidden = false;
      overlay.className = 'fc-overlay lost';
      overlay.innerHTML = `
        <p class="fc-title">⏱ Time's up!</p>
        <p>The cup is only ${Math.round(round.fill * 100)} % full.</p>
        <p class="fc-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="fc-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function showStats() {
      const pct = Math.floor(round.fill * 100);
      el('[data-fill]').style.width = `${pct}%`;
      el('[data-pct]').textContent = `${pct}%`;
      const left = Math.max(0, RULES.DURATION_MS - round.elapsed);
      el('[data-time]').textContent = `${(left / 1000).toFixed(1)} s`;
      el('[data-time-box]').classList.toggle('low', left < 5000);
    }

    // --- Controls: drag anywhere (board or hint), the cup follows the finger's x ------
    let dragging = null;
    function moveTo(e) {
      const r = canvas.getBoundingClientRect();
      setCup(round, (e.clientX - r.left) / r.width);
    }
    const onDown = (e) => {
      if (state !== 'running') return;
      e.preventDefault();
      dragging = e.pointerId;
      root.setPointerCapture(e.pointerId);
      moveTo(e);
    };
    const onMove = (e) => {
      if (dragging === e.pointerId && state === 'running') moveTo(e);
    };
    const onUp = (e) => {
      if (dragging === e.pointerId) dragging = null;
    };
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);

    const keyOf = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const onKeyDown = (e) => {
      const k = keyOf(e);
      if (KEYS.left.includes(k) || KEYS.right.includes(k)) {
        keysHeld.add(k);
        e.preventDefault();
      }
    };
    const onKeyUp = (e) => keysHeld.delete(keyOf(e));
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function keyMoves(dt) {
      const dir =
        (KEYS.right.some((k) => keysHeld.has(k)) ? 1 : 0) - (KEYS.left.some((k) => keysHeld.has(k)) ? 1 : 0);
      if (dir) setCup(round, round.cupX + dir * RULES.CUP_SPEED * (dt / 1000));
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(50, now - last); // cap: no jump after a lag or a hidden tab
      last = now;

      if (state === 'running') {
        keyMoves(dt);
        update(round, dt);
        for (const s of round.splashes) splashes.push({ ...s, born: now });
        round.splashes.length = 0;
        showStats();
        if (round.result) finish(now);
      }
      if (state === 'lost') {
        const left = RETRY_DELAY_MS - (now - lostAt);
        if (left <= 0) showRetry();
        else overlay.querySelector('[data-wait]').textContent = `Play again in ${Math.ceil(left / 1000)}`;
      }
      splashes = splashes.filter((s) => now - s.born < SPLASH_MS);

      draw(now);
      frame = requestAnimationFrame(loop);
    }

    // --- Size ---------------------------------------------------------------
    function resize() {
      w = board.clientWidth || 320; // the board fills the screen
      h = board.clientHeight || Math.round(w * 1.3);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, COLORS.bgTop);
      bg.addColorStop(1, COLORS.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Floor under the cup
      const cupH = Math.min(h * 0.13, w * 0.24);
      const floorY = RULES.CUP_Y * h + cupH;
      ctx.fillStyle = COLORS.floor;
      ctx.fillRect(0, floorY, w, h - floorY);

      drawDrops();
      drawCup(now, cupH);
      drawSplashes(now);
      drawBottle();
    }

    function drawDrops() {
      ctx.strokeStyle = COLORS.water;
      ctx.lineWidth = Math.max(2, w * 0.012);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const d of round.drops) {
        const x = d.x * w;
        const y = d.y * h;
        // A short streak along the drop's motion
        ctx.moveTo(x, y);
        ctx.lineTo(x - d.vx * w * 0.03, y - d.vy * h * 0.03);
      }
      ctx.stroke();
    }

    function drawCup(now, cupH) {
      const cw = RULES.CUP_WIDTH * w;
      const x = round.cupX * w - cw / 2;
      const top = RULES.CUP_Y * h;
      const inset = cw * 0.1; // the cup is a bit narrower at the bottom
      const shape = () => {
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + inset, top + cupH);
        ctx.lineTo(x + cw - inset, top + cupH);
        ctx.lineTo(x + cw, top);
      };

      // Water inside, clipped to the cup
      if (round.fill > 0) {
        ctx.save();
        shape();
        ctx.closePath();
        ctx.clip();
        const level = top + cupH * (1 - round.fill);
        const g = ctx.createLinearGradient(0, level, 0, top + cupH);
        g.addColorStop(0, COLORS.water);
        g.addColorStop(1, COLORS.waterDeep);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x, top + cupH);
        for (let px = 0; px <= cw; px += 4) {
          ctx.lineTo(x + px, level + Math.sin(px * 0.12 + now / 150) * 2);
        }
        ctx.lineTo(x + cw, top + cupH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Glass outline
      ctx.strokeStyle = COLORS.glass;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      shape();
      ctx.stroke();
    }

    function drawSplashes(now) {
      for (const s of splashes) {
        const t = (now - s.born) / SPLASH_MS;
        const x = s.x * w;
        const y = s.inCup ? RULES.CUP_Y * h : RULES.CUP_Y * h + Math.min(h * 0.13, w * 0.24);
        ctx.strokeStyle = `rgba(79, 195, 247, ${1 - t})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (s.inCup) ctx.ellipse(x, y + 4, 3 + t * 8, 1 + t * 2, 0, 0, Math.PI * 2);
        else {
          // Missed: two little droplets jumping off the floor
          ctx.arc(x - t * 10, y - Math.sin(t * Math.PI) * 10, 1.5, 0, Math.PI * 2);
          ctx.moveTo(x + t * 10 + 1.5, y - Math.sin(t * Math.PI) * 8);
          ctx.arc(x + t * 10, y - Math.sin(t * Math.PI) * 8, 1.5, 0, Math.PI * 2);
        }
        ctx.stroke();
      }
    }

    // The bottle, upside down and leaning toward where it's moving.
    function drawBottle() {
      const bw = w * 0.11;
      const bh = bw * 2.2;
      const mouthX = round.bottleX * w;
      const mouthY = RULES.BOTTLE_Y * h;
      const lean = Math.max(-0.5, Math.min(0.5, -round.bottleSpeed * 0.8));
      ctx.save();
      ctx.translate(mouthX, mouthY);
      ctx.rotate(Math.PI + lean); // upside down: the neck points to the water
      // Neck
      ctx.fillStyle = COLORS.bottle;
      ctx.fillRect(-bw * 0.18, -bw * 0.1, bw * 0.36, bw * 0.55);
      ctx.fillStyle = COLORS.cap;
      ctx.fillRect(-bw * 0.22, -bw * 0.12, bw * 0.44, bw * 0.12);
      // Body
      ctx.fillStyle = COLORS.bottle;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.18, bw * 0.45);
      ctx.quadraticCurveTo(-bw * 0.5, bw * 0.6, -bw * 0.5, bw * 0.95);
      ctx.lineTo(-bw * 0.5, bh);
      ctx.lineTo(bw * 0.5, bh);
      ctx.lineTo(bw * 0.5, bw * 0.95);
      ctx.quadraticCurveTo(bw * 0.5, bw * 0.6, bw * 0.18, bw * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Water left in the bottle (sits at the neck side, i.e. toward the ground)
      ctx.fillStyle = 'rgba(79, 195, 247, 0.55)';
      ctx.fillRect(-bw * 0.46, bw * 0.95, bw * 0.92, (bh - bw * 0.95) * 0.5);
      ctx.restore();
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
      container.replaceChildren();
    };
  },
};

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('fill-cup-styles')) return;
  const style = document.createElement('style');
  style.id = 'fill-cup-styles';
  style.textContent = `
    .fc { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; flex: 1;
          touch-action: none; user-select: none; -webkit-user-select: none; }
    .fc-hud { width: 100%; max-width: 480px; display: grid; grid-template-columns: auto 1fr auto auto;
              gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
    .fc-bar { height: 12px; border-radius: 6px; background: #1b2a3f; overflow: hidden; }
    .fc-fill { height: 100%; border-radius: 6px; background: linear-gradient(90deg, #0288d1, #4fc3f7); }
    .fc-time { font-weight: bold; white-space: nowrap; }
    .fc-time.low { color: #ff5252; }
    .fc-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center;
                flex: 1 1 0; min-height: 0; overflow: hidden; }
    .fc-board canvas { display: block; border-radius: 12px; touch-action: none;
                       box-shadow: 0 0 24px rgba(79, 195, 247, 0.25); transition: filter 0.4s; }
    .fc-board canvas.gray { filter: grayscale(1) brightness(0.55); }
    .fc-hint { padding: 10px; color: #9fd8ff; font-size: 0.95em; }
    .fc-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .fc-overlay[hidden] { display: none; }
    .fc-overlay.ready { background: rgba(4, 12, 24, 0.85); border-radius: 12px; }
    .fc-overlay p { margin: 4px 0; }
    .fc-tip { color: #9fd8ff; font-size: 0.92em; }
    .fc-title { font-size: 1.7em; font-weight: bold; }
    .fc-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .fc-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #4fc3f7; color: #032033; font-weight: bold; text-shadow: none; }
  `;
  document.head.append(style);
}
