// Mission (Civil engineering / Bâtiment): build the tower. A crane swings a floor left and right
// above the building; tap to drop it. What hangs over the edge is cut off, so the next floors are
// narrower. Build 12 floors in 15 s to win. Missing the tower → "Building collapsed!", time out →
// "Time's up!"; play again after 5 s.
// Rules and numbers are in tower.js.

import { RULES, createRound, update, drop, built } from './tower.js';

const RETRY_DELAY_MS = 5_000;
const DROP_ANIM_MS = 140; // a placed floor falls the last bit into place
const COLORS = {
  skyDay: ['#5fb4f0', '#bfe4ff'], // top, bottom
  skyEvening: ['#24245e', '#f29a5c'],
  dirt: '#7a5532',
  grass: '#4caf50',
  jib: '#ffc107',
  cable: '#37474f',
  floors: ['#b0bec5', '#cfd8dc'],
  window: '#4fc3f7',
  windowDark: '#0277bd',
  perfect: '#fff59d',
};

export default {
  id: 'tower',
  major: 'Civil engineering',
  title: 'Build the tower: stack the floors straight',

  start(container, { onDone }) {
    addStyles();
    container.innerHTML = `
      <div class="tw">
        <div class="tw-hud">
          <span class="tw-floor">🏗️ Floor <b data-floor>0</b> / ${RULES.FLOORS_TO_WIN}</span>
          <div class="tw-bar"><div class="tw-fill" data-bar></div></div>
          <span class="tw-streak" data-streak hidden></span>
          <span class="tw-time" data-time-box>⏱ <span data-time></span></span>
        </div>
        <div class="tw-board">
          <canvas></canvas>
          <div class="tw-overlay"></div>
        </div>
      </div>`;
    const board = container.querySelector('.tw-board');
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = container.querySelector('.tw-overlay');
    const el = (sel) => container.querySelector(sel);

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let round = createRound();
    let lostAt = 0;
    let placedAt = -Infinity; // when the last floor landed (drop animation)
    let pieces = []; // falling pieces: { x, y, w, vx, vy, rot, vr, born } (px, y = height of their top)
    let texts = []; // floating texts: { x, y, text, color, born }
    let flashUntil = 0;
    let shakeUntil = 0;
    let cam = 0; // how far the view has scrolled up (px)
    let geo = null;
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    showReady();
    showStats();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'tw-overlay ready';
      overlay.innerHTML = `
        <p class="tw-title">🏗️ Build the tower</p>
        <p>The crane swings a floor above the building.<br>
           <b>Tap</b> to drop it right on top.</p>
        <p>What hangs over the edge is cut off: the building gets narrower.
           Miss completely and it collapses!</p>
        <p>Build <b>${RULES.FLOORS_TO_WIN} floors</b> in <b>${RULES.DURATION_MS / 1000} seconds</b>.</p>
        <button type="button" class="tw-btn">Start</button>`;
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function startRound() {
      round = createRound();
      pieces = [];
      texts = [];
      cam = 0;
      placedAt = -Infinity;
      state = 'running';
      overlay.hidden = true;
      canvas.classList.remove('gray');
      showStats();
    }

    function finish(now) {
      if (round.result.outcome === 'won') {
        state = 'won';
        overlay.hidden = false;
        overlay.className = 'tw-overlay won';
        overlay.innerHTML = '<p class="tw-title">🏢 Building finished!</p>';
        onDone();
        return;
      }
      state = 'lost';
      lostAt = now;
      shakeUntil = now + 400;
      canvas.classList.add('gray');
      if (navigator.vibrate) navigator.vibrate(300);
      overlay.hidden = false;
      overlay.className = 'tw-overlay lost';
      const [title, reason] =
        round.result.reason === 'timeout'
          ? ["⏱ Time's up!",`The building wasn't finished in ${RULES.DURATION_MS / 1000} seconds.`]
          : ['❌ Building collapsed!', 'The floor missed the tower.'];
      overlay.innerHTML = `
        <p class="tw-title">${title}</p>
        <p>${reason}</p>
        <p class="tw-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="tw-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    function showStats() {
      const n = built(round);
      el('[data-floor]').textContent = n;
      el('[data-bar]').style.width = `${(n / RULES.FLOORS_TO_WIN) * 100}%`;
      const streak = el('[data-streak]');
      streak.hidden = round.perfectStreak < 2;
      streak.textContent = `✨ ×${round.perfectStreak}`;
      const left = Math.max(0, RULES.DURATION_MS - round.elapsed);
      el('[data-time]').textContent = `${(left / 1000).toFixed(1)} s`;
      el('[data-time-box]').classList.toggle('low', left < 5000);
    }

    // --- Input --------------------------------------------------------------
    function onDrop() {
      if (state !== 'running') return;
      const now = performance.now();
      const ev = drop(round);
      if (!ev) return;
      react(ev, now);
      showStats();
      if (round.result) finish(now);
    }
    function onPointerDown(e) {
      e.preventDefault();
      onDrop();
    }
    function onKeyDown(e) {
      if (e.key === ' ' || e.key === 'Enter') {
        if (state === 'running') e.preventDefault(); // space would scroll the page
        onDrop();
      }
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);

    // Effects for what just happened.
    function react(ev, now) {
      const { w, fh } = geo;
      const level = round.floors.length - 1; // index of the floor that just landed (or would have)
      if (ev.type === 'miss') {
        fall(ev.piece, (level + 1) * fh + fh * 1.6, now, 0); // where it hung
        return;
      }
      placedAt = now;
      const y = (level + 1) * fh; // top of the floor that just landed
      if (ev.type === 'perfect') {
        flashUntil = now + 350;
        const label = ev.streak >= 2 ? `Perfect! ×${ev.streak}` : 'Perfect!';
        texts.push({ x: (ev.floor.x + ev.floor.w / 2) * w, y: y + fh * 2.2, text: label, color: COLORS.perfect, born: now });
        if (navigator.vibrate) navigator.vibrate(40);
      } else {
        // The cut piece drifts away from the tower as it falls.
        const away = ev.cut.x < ev.floor.x ? -1 : 1;
        fall(ev.cut, y, now, away);
      }
    }

    function fall(piece, y, now, away) {
      pieces.push({
        x: piece.x * geo.w, y, w: piece.w * geo.w,
        vx: away * 40, vy: 0, rot: 0, vr: away * (1.5 + Math.random()), born: now,
      });
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(50, now - last); // cap: no jump after a lag or a hidden tab
      last = now;

      if (state === 'running') {
        update(round, dt);
        showStats();
        if (round.result) finish(now);
      }
      if (state === 'lost') {
        const left = RETRY_DELAY_MS - (now - lostAt);
        if (left <= 0) showRetry();
        else overlay.querySelector('[data-wait]').textContent = `Play again in ${Math.ceil(left / 1000)}`;
      }

      // Camera: keep the top of the tower a bit below the middle of the screen.
      const { h, fh, groundH } = geo;
      const top = round.floors.length * fh;
      const target = Math.max(0, top + groundH - h * 0.42);
      cam += (target - cam) * Math.min(1, dt * 0.006);

      // Falling pieces
      const s = dt / 1000;
      for (const p of pieces) {
        p.vy -= 1400 * s;
        p.y += p.vy * s;
        p.x += p.vx * s;
        p.rot += p.vr * s;
      }
      pieces = pieces.filter((p) => now - p.born < 2000);
      texts = texts.filter((t) => now - t.born < 900);

      draw(now);
      frame = requestAnimationFrame(loop);
    }

    // --- Size ---------------------------------------------------------------
    function resize() {
      const w = board.clientWidth || 320; // the board fills the screen
      const h = board.clientHeight || Math.round(w * 1.4);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const fh = Math.max(22, Math.min(34, w * 0.075)); // floor height
      geo = { w, h, fh, groundH: h * 0.12, jibY: Math.max(18, h * 0.05) };
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // Height above the ground (px) → screen y.
    const screenY = (height) => geo.h - geo.groundH - height + cam;

    // --- Drawing ------------------------------------------------------------
    function draw(now) {
      const { w, h, fh } = geo;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      if (now < shakeUntil) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6);

      drawSky();
      drawGround();

      // Built floors (the last one drops into place)
      const n = round.floors.length;
      round.floors.forEach((f, i) => {
        let y = screenY((i + 1) * fh);
        if (i === n - 1 && i > 0) {
          const t = Math.min(1, (now - placedAt) / DROP_ANIM_MS);
          y -= fh * 0.6 * (1 - t);
        }
        drawFloor(ctx, f.x * w, y, f.w * w, fh, i, i === n - 1 && now < flashUntil);
      });

      // The floor on the crane, hanging just above the tower
      const m = round.moving;
      const hookY = screenY(n * fh + fh * 1.6);
      if (m && (state === 'running' || state === 'ready')) {
        drawCrane(m.x * w + (m.w * w) / 2, hookY);
        drawFloor(ctx, m.x * w, hookY, m.w * w, fh, n, false);
      } else {
        drawCrane(w / 2, geo.jibY + fh);
      }

      for (const p of pieces) {
        ctx.save();
        ctx.translate(p.x + p.w / 2, screenY(p.y) + fh / 2);
        ctx.rotate(p.rot);
        drawFloor(ctx, -p.w / 2, -fh / 2, p.w, fh, 0, false);
        ctx.restore();
      }

      for (const t of texts) {
        const k = (now - t.born) / 900;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = t.color;
        ctx.font = `bold ${Math.round(fh * 0.8)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
        ctx.shadowBlur = 6;
        ctx.fillText(t.text, t.x, screenY(t.y) - k * 30);
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // The sky turns to evening as the building rises; clouds scroll slower than the tower.
    function drawSky() {
      const { w, h } = geo;
      const k = Math.min(1, built(round) / RULES.FLOORS_TO_WIN);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, mix(COLORS.skyDay[0], COLORS.skyEvening[0], k));
      g.addColorStop(1, mix(COLORS.skyDay[1], COLORS.skyEvening[1], k));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      for (const [cx, cy, r] of [[0.2, 0.3, 1], [0.75, 0.15, 0.8], [0.55, -0.4, 1.1], [0.15, -1, 0.9], [0.8, -1.5, 1]]) {
        const x = cx * w;
        const y = cy * h + cam * 0.4;
        if (y < -60 || y > h + 60) continue;
        const s = r * w * 0.06;
        ctx.beginPath();
        ctx.arc(x, y, s, 0, Math.PI * 2);
        ctx.arc(x + s, y + s * 0.2, s * 0.8, 0, Math.PI * 2);
        ctx.arc(x - s, y + s * 0.25, s * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawGround() {
      const { w, h, groundH } = geo;
      const top = screenY(0);
      if (top > h) return;
      ctx.fillStyle = COLORS.dirt;
      ctx.fillRect(0, top, w, groundH + h);
      ctx.fillStyle = COLORS.grass;
      ctx.fillRect(0, top, w, 6);
      // Site fence posts
      ctx.fillStyle = '#ff9800';
      for (let x = 8; x < w; x += 22) ctx.fillRect(x, top - 14, 4, 14);
      ctx.fillRect(0, top - 11, w, 3);
    }

    // The crane jib across the top of the screen, a trolley above the hook and the cable.
    function drawCrane(hookX, hookY) {
      const { w, jibY } = geo;
      ctx.save();
      ctx.strokeStyle = COLORS.cable;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hookX, jibY + 6);
      ctx.lineTo(hookX, hookY - 6);
      ctx.stroke();
      // Hook
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(hookX - 10, hookY);
      ctx.lineTo(hookX, hookY - 8);
      ctx.lineTo(hookX + 10, hookY);
      ctx.stroke();
      // Jib (lattice)
      ctx.fillStyle = COLORS.jib;
      ctx.fillRect(0, jibY - 6, w, 3);
      ctx.fillRect(0, jibY + 3, w, 3);
      ctx.strokeStyle = COLORS.jib;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x < w; x += 14) {
        ctx.moveTo(x, jibY + 4);
        ctx.lineTo(x + 7, jibY - 5);
        ctx.lineTo(x + 14, jibY + 4);
      }
      ctx.stroke();
      // Trolley
      ctx.fillStyle = '#455a64';
      ctx.fillRect(hookX - 9, jibY - 2, 18, 9);
      ctx.restore();
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('pointerdown', onPointerDown);
      container.replaceChildren();
    };
  },
};

// One floor: a concrete slab with a row of windows. The foundation (index 0) is darker.
function drawFloor(c, x, y, w, h, index, flash) {
  if (w <= 0) return;
  c.save();
  c.fillStyle = index === 0 ? '#78909c' : COLORS.floors[index % 2];
  c.fillRect(x, y, w, h);
  // Slab line on top
  c.fillStyle = 'rgba(0, 0, 0, 0.25)';
  c.fillRect(x, y, w, Math.max(2, h * 0.12));
  // Windows, evenly spread
  if (index > 0) {
    const ww = h * 0.45;
    const count = Math.floor((w - ww * 0.5) / (ww * 1.6));
    if (count > 0) {
      const gap = (w - count * ww) / (count + 1);
      for (let i = 0; i < count; i++) {
        const wx = x + gap + i * (ww + gap);
        const g = c.createLinearGradient(0, y + h * 0.3, 0, y + h * 0.85);
        g.addColorStop(0, COLORS.window);
        g.addColorStop(1, COLORS.windowDark);
        c.fillStyle = g;
        c.fillRect(wx, y + h * 0.3, ww, h * 0.55);
      }
    }
  }
  c.strokeStyle = flash ? COLORS.perfect : 'rgba(0, 0, 0, 0.35)';
  c.lineWidth = flash ? 3 : 1;
  if (flash) {
    c.shadowColor = COLORS.perfect;
    c.shadowBlur = 16;
  }
  c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  c.restore();
}

// Mixes two '#rrggbb' colors: k = 0 → a, k = 1 → b.
function mix(a, b, k) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * k)).join(', ')})`;
}

// The mission's own styles, added once. Kept here so the mission works on any page.
function addStyles() {
  if (document.getElementById('tower-styles')) return;
  const style = document.createElement('style');
  style.id = 'tower-styles';
  style.textContent = `
    .tw { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .tw-hud { width: 100%; max-width: 480px; display: grid; grid-template-columns: auto 1fr auto auto;
              gap: 10px; align-items: center; }
    .tw-floor { font-weight: bold; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .tw-bar { height: 10px; border-radius: 5px; background: #1b2a3f; overflow: hidden; }
    .tw-fill { height: 100%; width: 0; border-radius: 5px; background: #ffc107; transition: width 0.25s; }
    .tw-streak { color: #fff59d; font-weight: bold; }
    .tw-streak[hidden] { display: none; }
    .tw-time { font-weight: bold; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .tw-time.low { color: #ff5252; }
    .tw-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center; flex: 1 1 0; min-height: 0; overflow: hidden; }
    .tw-board canvas { display: block; border-radius: 12px; touch-action: none;
                       box-shadow: 0 0 24px rgba(255, 193, 7, 0.2); transition: filter 0.4s; }
    .tw-board canvas.gray { filter: grayscale(1) brightness(0.55); }
    .tw-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .tw-overlay[hidden] { display: none; }
    .tw-overlay.ready { background: rgba(10, 16, 30, 0.75); border-radius: 12px; }
    .tw-overlay p { margin: 4px 0; }
    .tw-title { font-size: 1.7em; font-weight: bold; }
    .tw-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .tw-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #ffc107; color: #2b1d00; font-weight: bold; text-shadow: none; }
  `;
  document.head.append(style);
}
