// A touch joystick, reusable by any mission. Drag the knob; it springs back when released.
// Arrow keys / WASD also work, for testing on a laptop.
//
//   const stick = createJoystick(parentEl);
//   stick.getVector()     -> { x, y } with length 0..1 (y down, like the screen)
//   stick.setEnabled(false)
//   stick.destroy()

const DEAD_ZONE = 0.15;
const KEYS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1], q: [-1, 0], z: [0, -1], // q/z: AZERTY keyboards
};

export function createJoystick(parent) {
  const base = document.createElement('div');
  base.className = 'joystick';
  const knob = document.createElement('div');
  knob.className = 'joystick-knob';
  base.append(knob);
  parent.append(base);

  let enabled = true;
  let pointerId = null;
  let touch = { x: 0, y: 0 };
  const keys = new Set();

  function setKnob(x, y) {
    const max = base.clientWidth / 2 - knob.clientWidth / 2;
    knob.style.transform = `translate(calc(-50% + ${x * max}px), calc(-50% + ${y * max}px))`;
  }

  function fromPointer(e) {
    const rect = base.getBoundingClientRect();
    const max = rect.width / 2 - knob.clientWidth / 2;
    let x = (e.clientX - rect.left - rect.width / 2) / max;
    let y = (e.clientY - rect.top - rect.height / 2) / max;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    touch = { x, y };
    setKnob(x, y);
  }

  function release() {
    pointerId = null;
    touch = { x: 0, y: 0 };
    setKnob(0, 0);
  }

  function onDown(e) {
    if (!enabled || pointerId !== null) return;
    pointerId = e.pointerId;
    base.setPointerCapture(e.pointerId);
    fromPointer(e);
    e.preventDefault();
  }
  function onMove(e) {
    if (e.pointerId === pointerId && enabled) fromPointer(e);
  }
  function onUp(e) {
    if (e.pointerId === pointerId) release();
  }
  function onKeyDown(e) {
    if (KEYS[e.key]) {
      keys.add(e.key);
      e.preventDefault(); // arrows would scroll the page
    }
  }
  function onKeyUp(e) {
    keys.delete(e.key);
  }

  base.addEventListener('pointerdown', onDown);
  base.addEventListener('pointermove', onMove);
  base.addEventListener('pointerup', onUp);
  base.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    getVector() {
      if (!enabled) return { x: 0, y: 0 };
      let { x, y } = touch;
      if (pointerId === null && keys.size) {
        x = 0;
        y = 0;
        for (const k of keys) {
          x += KEYS[k][0];
          y += KEYS[k][1];
        }
        const len = Math.hypot(x, y);
        if (len) {
          x /= len;
          y /= len;
        }
      }
      return Math.hypot(x, y) < DEAD_ZONE ? { x: 0, y: 0 } : { x, y };
    },
    setEnabled(on) {
      enabled = on;
      base.classList.toggle('disabled', !on);
      if (!on) {
        release();
        keys.clear();
      }
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      base.remove();
    },
  };
}
