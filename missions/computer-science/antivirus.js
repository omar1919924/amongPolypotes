// Mission (Computer science): you are the antivirus. The PC is in the middle and packets fly in
// from every direction: tap the red viruses, let the green safe files through. Hold on for 20 s.
// Lost (PC hacked, or user unhappy) → "Antivirus deleted!" with the reason, then after 5 s the
// player can play again. Rules and numbers are in packets.js.

import { RULES, createRound, update, tapPacket } from './packets.js';

const RETRY_DELAY_MS = 5_000;
const COLORS = {
  bgTop: '#070f1e',
  bgBottom: '#0f1c38',
  cable: '56, 200, 255',
  safe: '#22d36b',
  virus: '#ff3b4e',
};

export default {
  id: 'antivirus',
  major: 'Computer science',
  title: 'Be the antivirus: delete the viruses, keep the safe files',

  start(container, { onDone }) {
    addStyles();
    container.innerHTML = `
      <div class="av">
        <div class="av-hud">
          <div class="av-stat"><span class="av-label">💻 PC</span>
            <div class="av-bar"><div class="av-fill" data-bar="pc"></div></div><b data-val="pc">100%</b></div>
          <div class="av-stat"><span class="av-label"><span data-mood>🙂</span> User</span>
            <div class="av-bar"><div class="av-fill" data-bar="user"></div></div><b data-val="user">100%</b></div>
          <div class="av-time">⏱ <span data-time></span><div class="av-virus" data-virus hidden></div></div>
        </div>
        <div class="av-board">
          <canvas></canvas>
          <div class="av-overlay"></div>
        </div>
      </div>`;
    const board = container.querySelector('.av-board');
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const overlay = container.querySelector('.av-overlay');
    const el = (sel) => container.querySelector(sel);

    // --- State --------------------------------------------------------------
    // 'ready' → 'running' → 'won', or → 'lost' (5 s) → 'retry' → 'running'
    let state = 'ready';
    let round = createRound();
    let lostAt = 0;
    let effects = []; // particles and floating texts
    let shakeUntil = 0;
    let pcFlashUntil = 0;
    let geo = null; // sizes and positions, recomputed on resize
    let staticLayer = null;
    let last = performance.now();
    let frame = requestAnimationFrame(loop);

    showReady();
    showStats();

    function showReady() {
      overlay.hidden = false;
      overlay.className = 'av-overlay ready';
      overlay.innerHTML = `
        <p class="av-title">🛡️ You are the antivirus</p>
        <p>Tap the <b class="red">red viruses</b> before they reach the PC:
           each one that gets through makes all viruses faster.<br>
           Let the <b class="green">green files</b> through: deleting one upsets the user.</p>
        <p>Hold on for ${RULES.DURATION_MS / 1000} seconds.</p>
        <button type="button" class="av-btn">Start</button>`;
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
        overlay.className = 'av-overlay won';
        overlay.innerHTML = '<p class="av-title">🛡️ PC protected!</p>';
        onDone();
        return;
      }
      state = 'lost';
      lostAt = now;
      canvas.classList.add('gray');
      if (navigator.vibrate) navigator.vibrate(300);
      const reason =
        round.result.reason === 'hacked'
          ? '💀 The PC got hacked: too many viruses got through.'
          : '😡 The user is fed up: you deleted too many safe files.';
      overlay.hidden = false;
      overlay.className = 'av-overlay lost';
      overlay.innerHTML = `
        <p class="av-title">❌ Antivirus deleted!</p>
        <p>${reason}</p>
        <p class="av-wait" data-wait></p>`;
    }

    function showRetry() {
      state = 'retry';
      overlay.querySelector('[data-wait]').innerHTML =
        '<button type="button" class="av-btn">Play again</button>';
      overlay.querySelector('button').addEventListener('click', startRound);
    }

    // --- Loop ---------------------------------------------------------------
    function loop(now) {
      const dt = Math.min(50, now - last); // cap: no jump after a lag or a hidden tab
      last = now;

      if (state === 'running') {
        for (const ev of update(round, dt)) react(ev, now);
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

    // Effects for what just happened.
    function react(ev, now) {
      const { x, y } = packetPos(ev.packet);
      if (ev.type === 'killed') {
        burst(x, y, COLORS.virus, now);
        floatText(x, y, '🗑️', '#fff', now);
      } else if (ev.type === 'safeDeleted') {
        burst(x, y, '#9e9e9e', now);
        floatText(x, y, `-${RULES.SAFE_DELETE_DAMAGE}% 😠`, '#ffb300', now);
        if (navigator.vibrate) navigator.vibrate(80);
      } else if (ev.type === 'breach') {
        shakeUntil = now + 300;
        pcFlashUntil = now + 400;
        floatText(geo.pc.x, geo.pc.y - geo.pc.h * 0.7, `-${RULES.VIRUS_PC_DAMAGE}% 💻`, COLORS.virus, now);
        floatText(geo.pc.x, geo.pc.y + geo.pc.h * 1.1,
          `🦠 +${Math.round(RULES.VIRUS_SPEEDUP_PER_BREACH * 100)}% speed`, '#ff8a95', now);
        if (navigator.vibrate) navigator.vibrate(120);
      } else if (ev.type === 'delivered') {
        floatText(geo.pc.x, geo.pc.y - geo.pc.h * 0.7, '✓', COLORS.safe, now);
      }
    }

    function showStats() {
      for (const key of ['pc', 'user']) {
        const v = round[key];
        const fill = el(`[data-bar="${key}"]`);
        fill.style.width = `${v}%`;
        fill.style.background = v > 60 ? '#22d36b' : v > 30 ? '#ffb300' : '#ff3b4e';
        el(`[data-val="${key}"]`).textContent = `${v}%`;
      }
      el('[data-mood]').textContent = round.user > 60 ? '🙂' : round.user > 30 ? '😐' : '😠';
      const left = Math.max(0, RULES.DURATION_MS - round.elapsed);
      el('[data-time]').textContent = `${(left / 1000).toFixed(1)} s`;
      // How much faster the viruses got (each one that reached the PC adds 10 %).
      const boost = Math.round((round.virusSpeed - 1) * 100);
      const virusEl = el('[data-virus]');
      virusEl.hidden = boost <= 0;
      virusEl.textContent = `🦠 +${boost}% speed`;
    }

    // --- Tapping ------------------------------------------------------------
    function onPointerDown(e) {
      if (state !== 'running') return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      // The closest packet within reach (generous, for fingers).
      let best = null;
      let bestD = geo.hit;
      for (const p of round.packets) {
        const { x, y } = packetPos(p);
        const d = Math.hypot(px - x, py - y);
        if (d < bestD) {
          best = p;
          bestD = d;
        }
      }
      if (!best) return;
      const ev = tapPacket(round, best.id);
      if (ev) react(ev, performance.now());
      showStats();
      if (round.result) finish(performance.now());
    }
    canvas.addEventListener('pointerdown', onPointerDown);

    // --- Size & positions ---------------------------------------------------
    function resize() {
      const w = board.clientWidth || 320; // the board fills the screen
      const h = board.clientHeight || Math.round(w * 1.25);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // The PC sits in the middle; packets stop (and hit) when they reach its edge.
      const pc = { x: w / 2, y: h / 2, w: w * 0.32, h: w * 0.22 };
      const size = Math.max(28, Math.min(44, w * 0.08));
      geo = { w, h, pc, size, hit: size * 0.95, arrive: pc.w * 0.5, margin: size * 0.6 };
      staticLayer = drawStatic(geo, dpr);
    }
    window.addEventListener('resize', resize); // also fires when a phone rotates
    resize();

    // From the screen edge (in the packet's direction) straight to the PC.
    function packetPos(p) {
      const { pc, w, h, arrive, margin } = geo;
      const dx = Math.cos(p.angle);
      const dy = Math.sin(p.angle);
      const toEdge = Math.min(
        Math.abs(dx) > 1e-6 ? (w / 2 - margin) / Math.abs(dx) : Infinity,
        Math.abs(dy) > 1e-6 ? (h / 2 - margin) / Math.abs(dy) : Infinity,
      );
      const t = Math.min(1, p.progress);
      const dist = toEdge + (arrive - toEdge) * t;
      const side = Math.sin(p.wobble + t * 9) * w * 0.008; // small sideways wobble
      return { x: pc.x + dx * dist - dy * side, y: pc.y + dy * dist + dx * side };
    }

    // --- Drawing ------------------------------------------------------------
    function burst(x, y, color, now) {
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
        const speed = 60 + Math.random() * 90;
        effects.push({ kind: 'spark', x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, color, born: now, life: 450 });
      }
    }
    function floatText(x, y, text, color, now) {
      effects.push({ kind: 'text', x, y, text, color, born: now, life: 900 });
    }

    function draw(now) {
      const { w, h } = geo;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      if (now < shakeUntil) ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      if (staticLayer) ctx.drawImage(staticLayer, 0, 0, w, h);
      drawShield(ctx, geo, now);
      drawPc(ctx, geo, round.pc, now < pcFlashUntil);
      for (const p of round.packets) {
        const { x, y } = packetPos(p);
        drawStreak(ctx, p, x, y, geo.size);
        drawPacket(ctx, p.kind, x, y, geo.size);
      }
      drawEffects(now);
      ctx.restore();
    }

    function drawEffects(now) {
      effects = effects.filter((f) => now - f.born < f.life);
      for (const f of effects) {
        const t = (now - f.born) / f.life; // 0 → 1
        ctx.globalAlpha = 1 - t;
        if (f.kind === 'spark') {
          const s = t * f.life / 1000;
          ctx.fillStyle = f.color;
          ctx.beginPath();
          ctx.arc(f.x + f.vx * s, f.y + f.vy * s, 3 * (1 - t) + 1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = f.color;
          ctx.font = `bold ${Math.round(geo.size * 0.5)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(f.text, f.x, f.y - t * 40);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Cleanup: called when the mission is closed.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      container.replaceChildren();
    };
  },
};

// Background: dark radial glow around the PC, faint binary digits and radar rings. Drawn once per size.
function drawStatic(geo, dpr) {
  const { w, h, pc } = geo;
  const layer = document.createElement('canvas');
  layer.width = Math.round(w * dpr);
  layer.height = Math.round(h * dpr);
  const c = layer.getContext('2d');
  c.scale(dpr, dpr);

  const far = Math.hypot(w, h) / 2;
  const bg = c.createRadialGradient(pc.x, pc.y, 0, pc.x, pc.y, far);
  bg.addColorStop(0, COLORS.bgBottom);
  bg.addColorStop(1, COLORS.bgTop);
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);

  // Faint binary digits all over: the internet around the PC
  c.font = `${Math.round(w * 0.028)}px monospace`;
  c.textAlign = 'center';
  c.fillStyle = 'rgba(56, 200, 255, 0.07)';
  for (let x = w * 0.04; x < w; x += w * 0.07) {
    for (let y = w * 0.05; y < h; y += w * 0.045) {
      c.fillText(Math.random() < 0.5 ? '0' : '1', x, y);
    }
  }

  // Radar rings around the PC
  c.strokeStyle = `rgba(${COLORS.cable}, 0.12)`;
  c.lineWidth = 1;
  for (let r = pc.w * 0.8; r < far; r += pc.w * 0.55) {
    c.beginPath();
    c.arc(pc.x, pc.y, r, 0, Math.PI * 2);
    c.stroke();
  }
  return layer;
}

// The antivirus shield: a pulsing ring around the PC.
function drawShield(c, geo, now) {
  const { pc } = geo;
  const pulse = 0.5 + 0.5 * Math.sin(now / 300);
  c.save();
  c.strokeStyle = `rgba(${COLORS.cable}, ${0.25 + 0.25 * pulse})`;
  c.lineWidth = 3;
  c.setLineDash([10, 8]);
  c.lineDashOffset = -now / 40;
  c.shadowColor = `rgba(${COLORS.cable}, 0.9)`;
  c.shadowBlur = 10;
  c.beginPath();
  c.arc(pc.x, pc.y, geo.arrive + geo.size * 0.15, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

// A short glowing streak behind a packet, pointing back to where it comes from.
function drawStreak(c, p, x, y, size) {
  const color = p.kind === 'virus' ? '255, 59, 78' : '34, 211, 107';
  const bx = x + Math.cos(p.angle) * size * 1.4;
  const by = y + Math.sin(p.angle) * size * 1.4;
  const g = c.createLinearGradient(x, y, bx, by);
  g.addColorStop(0, `rgba(${color}, 0.45)`);
  g.addColorStop(1, `rgba(${color}, 0)`);
  c.save();
  c.strokeStyle = g;
  c.lineWidth = size * 0.35;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(bx, by);
  c.stroke();
  c.restore();
}

// The PC monitor: the screen goes from green to red as its health drops; flashes red when hit.
function drawPc(c, geo, health, hit) {
  const { x, y, w, h } = geo.pc;
  c.save();
  // Stand
  c.fillStyle = '#90a4ae';
  c.fillRect(x - w * 0.07, y + h / 2, w * 0.14, h * 0.22);
  c.fillRect(x - w * 0.22, y + h / 2 + h * 0.2, w * 0.44, h * 0.08);
  // Frame
  c.shadowColor = hit ? COLORS.virus : 'rgba(56, 200, 255, 0.6)';
  c.shadowBlur = hit ? 30 : 14;
  c.fillStyle = '#cfd8dc';
  roundRect(c, x - w / 2, y - h / 2, w, h, 8);
  c.fill();
  c.shadowBlur = 0;
  // Screen
  const healthy = Math.max(0, Math.min(1, health / 100));
  c.fillStyle = hit ? '#b71c1c' : `rgb(${Math.round(200 - 170 * healthy)}, ${Math.round(40 + 150 * healthy)}, ${Math.round(70 + 40 * healthy)})`;
  roundRect(c, x - w / 2 + 6, y - h / 2 + 6, w - 12, h - 12, 4);
  c.fill();
  c.fillStyle = '#fff';
  c.font = `bold ${Math.round(h * 0.34)}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(`🛡️ ${health}%`, x, y);
  c.restore();
}

// A packet: green = safe file (document icon), red = virus (bug icon).
function drawPacket(c, kind, x, y, size) {
  const virus = kind === 'virus';
  const color = virus ? COLORS.virus : COLORS.safe;
  const s = size;
  c.save();
  c.shadowColor = color;
  c.shadowBlur = s * 0.45;
  c.fillStyle = virus ? '#3a0a12' : '#062e18';
  c.strokeStyle = color;
  c.lineWidth = 2.5;
  roundRect(c, x - s / 2, y - s / 2, s, s, s * 0.22);
  c.fill();
  c.stroke();
  c.shadowBlur = 0;
  if (virus) drawBug(c, x, y, s, color);
  else drawFile(c, x, y, s, color);
  c.restore();
}

function drawBug(c, x, y, s, color) {
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = Math.max(1.5, s * 0.05);
  // Legs
  for (const dy of [-0.12, 0.02, 0.16]) {
    c.beginPath();
    c.moveTo(x - s * 0.3, y + s * (dy - 0.04));
    c.lineTo(x + s * 0.3, y + s * (dy + 0.04));
    c.moveTo(x + s * 0.3, y + s * (dy - 0.04));
    c.lineTo(x - s * 0.3, y + s * (dy + 0.04));
    c.stroke();
  }
  // Body + head
  c.beginPath();
  c.ellipse(x, y + s * 0.04, s * 0.16, s * 0.22, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(x, y - s * 0.22, s * 0.1, 0, Math.PI * 2);
  c.fill();
  // Antennae
  c.beginPath();
  c.moveTo(x - s * 0.04, y - s * 0.3);
  c.lineTo(x - s * 0.14, y - s * 0.4);
  c.moveTo(x + s * 0.04, y - s * 0.3);
  c.lineTo(x + s * 0.14, y - s * 0.4);
  c.stroke();
  // Eyes
  c.fillStyle = '#fff';
  c.fillRect(x - s * 0.06, y - s * 0.25, s * 0.04, s * 0.04);
  c.fillRect(x + s * 0.02, y - s * 0.25, s * 0.04, s * 0.04);
}

function drawFile(c, x, y, s, color) {
  const fw = s * 0.42;
  const fh = s * 0.54;
  const left = x - fw / 2;
  const top = y - fh / 2;
  const fold = fw * 0.32;
  c.fillStyle = '#e8fff1';
  c.beginPath();
  c.moveTo(left, top);
  c.lineTo(left + fw - fold, top);
  c.lineTo(left + fw, top + fold);
  c.lineTo(left + fw, top + fh);
  c.lineTo(left, top + fh);
  c.closePath();
  c.fill();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(left + fw - fold, top);
  c.lineTo(left + fw - fold, top + fold);
  c.lineTo(left + fw, top + fold);
  c.closePath();
  c.fill();
  c.fillRect(left + fw * 0.15, top + fh * 0.45, fw * 0.7, s * 0.04);
  c.fillRect(left + fw * 0.15, top + fh * 0.62, fw * 0.7, s * 0.04);
  c.fillRect(left + fw * 0.15, top + fh * 0.79, fw * 0.45, s * 0.04);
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
  if (document.getElementById('antivirus-styles')) return;
  const style = document.createElement('style');
  style.id = 'antivirus-styles';
  style.textContent = `
    .av { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%;
          user-select: none; -webkit-user-select: none; }
    .av-hud { width: 100%; max-width: 480px; display: grid; grid-template-columns: 1fr 1fr auto;
              gap: 8px; align-items: center; }
    .av-stat { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto;
               column-gap: 6px; font-size: 0.85em; }
    .av-label { grid-column: 1 / 3; }
    .av-bar { height: 10px; border-radius: 5px; background: #1b2a3f; overflow: hidden; align-self: center; }
    .av-fill { height: 100%; width: 100%; border-radius: 5px; transition: width 0.25s, background 0.25s; }
    .av-time { font-weight: bold; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .av-virus { color: #ff6b78; font-size: 0.8em; }
    .av-board { position: relative; width: 100%; display: flex; justify-content: center; align-items: center; flex: 1 1 0; min-height: 0; overflow: hidden; }
    .av-board canvas { display: block; border-radius: 12px; touch-action: none;
                       box-shadow: 0 0 24px rgba(56, 200, 255, 0.2); transition: filter 0.4s; }
    .av-board canvas.gray { filter: grayscale(1) brightness(0.55); }
    .av-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                  justify-content: center; gap: 6px; padding: 16px; color: #fff; text-align: center;
                  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9); }
    .av-overlay[hidden] { display: none; }
    .av-overlay.ready { background: rgba(4, 10, 22, 0.78); border-radius: 12px; }
    .av-overlay p { margin: 4px 0; }
    .av-title { font-size: 1.7em; font-weight: bold; }
    .av-overlay .red { color: #ff6b78; }
    .av-overlay .green { color: #4ff08f; }
    .av-wait { font-size: 1.6em; font-weight: bold; margin-top: 10px !important; }
    .av-btn { font-size: 1.15em; padding: 0.6em 1.6em; border: none; border-radius: 10px;
              background: #38c8ff; color: #04202c; font-weight: bold; text-shadow: none; }
  `;
  document.head.append(style);
}
