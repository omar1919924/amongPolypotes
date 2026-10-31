// Mission (Electronics): wave correction. Two power coils make two sine waves (red, yellow); the
// player drags the yellow slider to keep it opposite the red one (180° apart), so their sum (the
// output line) stays flat. The yellow coil drifts by itself. Output too wavy → the overload meter fills; full → "Coils
// overloaded!", play again after 5 s; hold on 20 s to win. Rules and numbers are in waves.js.

import { RULES, createRound, update, setSlider, phases } from './waves.js';

const TAU = Math.PI * 2;
const RETRY_DELAY_MS = 5_000;
const KEY_SPEED = 2.2; // rad/s when a slider is moved with the keyboard
const WAVE_SPEED = TAU * 0.8; // the waves scroll (rad/s)
const COLORS = {
  bgTop: '#0b1430',
  bgBottom: '#060a1a',
  grid: 'rgba(120, 160, 255, 0.10)',
  coils: ['#ff5252', '#ffd54f'], // red (fixed), yellow (slider)
  flat: '#69f0ae',
  ok: '#ffd54f',
  bad: '#ff3b30',
};
// Keys that move the yellow slider: Q/A·D (ZQSD and WASD) or the arrows.
const KEYS = [{ down: ['a', 'q', 'ArrowLeft'], up: ['d', 'ArrowRight'] }];

export default {
  id: 'wave_correction',
  major: 'Electronics',
  title: 'Wave correction: realign the two power coils',

  start(container, { onDone }) {
    addStyles();
    container.innerHTML = `
      <div class="wc">
        <div class="wc-hud">
          <span class="wc-label">⚡ Overload</span>
          <div class="wc-bar"><div class="wc-fill" data-fill></div></div>
          <b data-overload></b>
          <span class="wc-time" data-time-box>⏱ <span data-time></span></span>
        </div>
        <div class="wc-board">
          <canvas></canvas>
          <div class="wc-overlay"></div>
        </div>
        <div class="wc-sliders">
          ${[0]
            .map(
              (k) => `
          <div class="wc-slider" data-slider="${k}" style="--c: ${COLORS.coils[k + 1]}">
            <span class="wc-slider-name">Yellow</span>
            <div class="wc-track"><div class="wc-thumb"></div></div>
          </div>`,
            )
            .join('')}
        </div>
      </div>`;
    const board = container.querySelector('.wc-board');
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = container.querySelector('.wc-overlay');
    const el = (sel) => container.querySelector(sel);
    const sliders = [...container.querySelectorAll('.wc-slider')];

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let round = createRound();
    let lostAt = 0;
    let geo = null;
    const keysHeld = new Set();
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    showReady();
    showStats();
    showSliders();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'wc-overlay ready';
      overlay.innerHTML = `
        <p class="wc-title">⚡ Wave correction</p>
        <p>Two power coils make two waves.<br>
           The <b>white output line</b> is their sum.</p>
        <p>Drag the <b style="color:${COLORS.coils[1]}">yellow</b> slider until the
           <b>output is a flat line</b>. The yellow coil drifts, so keep correcting!</p>
        <p class="wc-tip">Tip: the <b style="color:${COLORS.coils[0]}">red</b> and
           <b style="color:${COLORS.coils[1]}">yellow</b> waves cancel out when they are
           <b>opposite</b> (180° apart).</p>
        <p>Don't overload for ${RULES.DURATION_MS / 1000} seconds.</p>
        <button type="button" class="wc-btn">Start</button>`;
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function startRound() {
      round = createRound();
      state = 'running';
      overlay.hidden = true;
      canvas.classList.remove('gray');
      showStats();
      showSliders();
    }

    function finish(now) {
      if (round.result.outcome === 'won') {
        state = 'won';
        overlay.hidden = false;
        overlay.className = 'wc-overlay won';
        overlay.innerHTML = '<p class="wc-title">⚡ Power restored!</p>';
        onDone();
        return;
      }
      state = 'lost';
      lostAt = now;
      canvas.classList.add('gray');
      if (navigator.vibrate) navigator.vibrate(300);
      overlay.hidden = false;
      overlay.className = 'wc-overlay lost';
      overlay.innerHTML = `
        <p class="wc-title">💥 Coils overloaded!</p>
        <p>The output stayed too wavy for too long.</p>
        <p class="wc-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="wc-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function showStats() {
      const pct = Math.round(round.overload * 100);
      const fill = el('[data-fill]');
      fill.style.width = `${pct}%`;
      fill.style.background = round.overload < 0.5 ? '#ffd54f' : round.overload < 0.8 ? '#ff9100' : '#ff3b30';
      el('[data-overload]').textContent = `${pct}%`;
      const left = Math.max(0, RULES.DURATION_MS - round.elapsed);
      el('[data-time]').textContent = `${(left / 1000).toFixed(1)} s`;
      el('[data-time-box]').classList.toggle('low', left < 5000);
    }

    // Thumbs follow the slider values.
    function showSliders() {
      sliders.forEach((s, k) => {
        s.querySelector('.wc-thumb').style.left = `${(round.sliders[k] / TAU) * 100}%`;
      });
    }

    // --- Sliders (touch / mouse; one finger per slider) ----------------------
    const dragging = new Map(); // pointerId → slider index
    function moveTo(k, e) {
      const track = sliders[k].querySelector('.wc-track');
      const r = track.getBoundingClientRect();
      const t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      setSlider(round, k, t * TAU);
      showSliders();
    }
    const onDown = (e) => {
      if (state !== 'running') return;
      e.preventDefault();
      const k = Number(e.currentTarget.dataset.slider);
      dragging.set(e.pointerId, k);
      e.currentTarget.setPointerCapture(e.pointerId);
      moveTo(k, e);
    };
    const onMove = (e) => {
      if (!dragging.has(e.pointerId) || state !== 'running') return;
      moveTo(dragging.get(e.pointerId), e);
    };
    const onUp = (e) => {
      dragging.delete(e.pointerId);
    };
    for (const s of sliders) {
      s.addEventListener('pointerdown', onDown);
      s.addEventListener('pointermove', onMove);
      s.addEventListener('pointerup', onUp);
      s.addEventListener('pointercancel', onUp);
    }

    // --- Keyboard (testing on a computer) ------------------------------------
    const onKeyDown = (e) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (KEYS.some((m) => m.down.includes(key) || m.up.includes(key))) {
        keysHeld.add(key);
        e.preventDefault();
      }
    };
    const onKeyUp = (e) => {
      keysHeld.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function keyMoves(dt) {
      KEYS.forEach((m, k) => {
        const dir = (m.up.some((x) => keysHeld.has(x)) ? 1 : 0) - (m.down.some((x) => keysHeld.has(x)) ? 1 : 0);
        if (dir) {
          setSlider(round, k, round.sliders[k] + dir * KEY_SPEED * (dt / 1000));
          showSliders();
        }
      });
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(50, now - last); // cap: no jump after a lag or a hidden tab
      last = now;

      if (state === 'running') {
        keyMoves(dt);
        update(round, dt);
        showStats();
        if (round.result) finish(now);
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
      const w = board.clientWidth || 320; // the board fills the screen
      const h = board.clientHeight || Math.round(w * 1.1);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Top lane: the coils. Bottom lane: the output.
      geo = {
        w,
        h,
        coilsY: h * 0.3,
        coilsAmp: h * 0.2,
        outY: h * 0.76,
        outAmp: h * 0.16,
        wavelength: w / 2, // two waves across the screen
      };
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const { w, h, coilsY, coilsAmp, outY, outAmp } = geo;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, COLORS.bgTop);
      bg.addColorStop(1, COLORS.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Overload glow behind the output lane
      if (round.overload > 0) {
        const glow = ctx.createRadialGradient(w / 2, outY, 0, w / 2, outY, w * 0.7);
        glow.addColorStop(0, `rgba(255, 59, 48, ${0.35 * round.overload})`);
        glow.addColorStop(1, 'rgba(255, 59, 48, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, outY - h * 0.25, w, h * 0.5);
      }

      drawGrid(coilsY, coilsAmp);
      drawGrid(outY, outAmp);

      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(230, 240, 255, 0.7)';
      ctx.fillText('COILS', 10, coilsY - coilsAmp - 10);
      ctx.fillText('OUTPUT', 10, outY - outAmp - 10);

      const t = state === 'running' ? now / 1000 : 0;
      const ph = phases(round);

      // The coil waves
      ctx.lineWidth = 3;
      ph.forEach((p, k) => {
        ctx.strokeStyle = COLORS.coils[k];
        ctx.shadowColor = COLORS.coils[k];
        ctx.shadowBlur = 8;
        tracePath((x) => coilsY - coilsAmp * Math.sin(angleAt(x, t) + p));
        ctx.stroke();
      });

      // Target: a flat dashed line
      ctx.shadowBlur = 0;
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = 'rgba(105, 240, 174, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, outY);
      ctx.lineTo(w, outY);
      ctx.stroke();
      ctx.setLineDash([]);

      // The output: the exact sum of the waves, a bit shaky when it's bad
      const color = round.output <= RULES.FLAT ? COLORS.flat : round.output <= RULES.SAFE ? COLORS.ok : COLORS.bad;
      const shake = round.output > RULES.SAFE && state === 'running' ? round.output * 3 : 0;
      ctx.strokeStyle = state === 'running' ? '#ffffff' : color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 4;
      tracePath((x) => {
        const a = angleAt(x, t);
        const sum = ph.reduce((acc, p) => acc + Math.sin(a + p), 0) / ph.length;
        return outY - outAmp * sum + (shake ? (Math.random() - 0.5) * shake : 0);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Status under the output
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = color;
      const status = round.output <= RULES.FLAT ? 'STABLE ✓' : round.output <= RULES.SAFE ? 'ALMOST' : 'UNSTABLE';
      ctx.fillText(status, w / 2, Math.min(h - 10, outY + outAmp + 26));
      ctx.textAlign = 'left';
    }

    function angleAt(x, t) {
      return (x / geo.wavelength) * TAU - t * WAVE_SPEED;
    }

    function tracePath(yAt) {
      ctx.beginPath();
      for (let x = 0; x <= geo.w; x += 4) {
        const y = yAt(x);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }

    function drawGrid(y, amp) {
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const dy of [-amp, 0, amp]) {
        ctx.moveTo(0, y + dy);
        ctx.lineTo(geo.w, y + dy);
      }
      for (let x = 0; x <= geo.w; x += geo.wavelength / 4) {
        ctx.moveTo(x, y - amp);
        ctx.lineTo(x, y + amp);
      }
      ctx.stroke();
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      for (const s of sliders) {
        s.removeEventListener('pointerdown', onDown);
        s.removeEventListener('pointermove', onMove);
        s.removeEventListener('pointerup', onUp);
        s.removeEventListener('pointercancel', onUp);
      }
      container.replaceChildren();
    };
  },
};

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('wave-correction-styles')) return;
  const style = document.createElement('style');
  style.id = 'wave-correction-styles';
  style.textContent = `
    .wc { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .wc-hud { width: 100%; max-width: 480px; display: grid; grid-template-columns: auto 1fr auto auto;
              gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
    .wc-bar { position: relative; height: 12px; border-radius: 6px; background: #1b2a3f; overflow: hidden; }
    .wc-fill { height: 100%; border-radius: 6px; transition: background 0.25s; }
    .wc-time { font-weight: bold; white-space: nowrap; }
    .wc-time.low { color: #69f0ae; }
    .wc-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center;
                flex: 1 1 0; min-height: 0; overflow: hidden; }
    .wc-board canvas { display: block; border-radius: 12px; touch-action: none;
                       box-shadow: 0 0 24px rgba(120, 160, 255, 0.25); transition: filter 0.4s; }
    .wc-board canvas.gray { filter: grayscale(1) brightness(0.55); }
    .wc-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .wc-overlay[hidden] { display: none; }
    .wc-overlay.ready { background: rgba(4, 8, 22, 0.85); border-radius: 12px; }
    .wc-overlay p { margin: 4px 0; }
    .wc-tip { color: #b3c7ff; font-size: 0.92em; }
    .wc-title { font-size: 1.7em; font-weight: bold; }
    .wc-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .wc-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #ffd54f; color: #241a00; font-weight: bold; text-shadow: none; }
    .wc-sliders { width: 100%; max-width: 480px; display: flex; flex-direction: column; gap: 6px; }
    .wc-slider { display: grid; grid-template-columns: 4.2em 1fr; align-items: center; gap: 10px;
                 padding: 10px 14px; touch-action: none; cursor: pointer; }
    .wc-slider-name { font-weight: bold; color: var(--c); }
    .wc-track { position: relative; height: 10px; border-radius: 5px; background: #1b2a3f;
                box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 40%, transparent); }
    .wc-thumb { position: absolute; top: 50%; width: 34px; height: 34px; border-radius: 50%;
                transform: translate(-50%, -50%); background: var(--c);
                box-shadow: 0 0 12px var(--c), inset 0 0 0 3px rgba(255, 255, 255, 0.35); }
  `;
  document.head.append(style);
}
