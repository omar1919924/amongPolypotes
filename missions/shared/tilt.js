// Where "down" is on the screen, from the phone's sensors. Reusable by any mission.
// Without a sensor (laptop, permission refused, plain http) it falls back to a virtual "down" that
// the player turns with the arrow keys / A-D / Q-D or with on-screen buttons (see turnBy).
//
//   const tilt = createTilt();
//   await tilt.enable()    // call from a tap (iPhone asks for permission here)
//   tilt.getDownAngle()    -> radians on the screen (0 = right, π/2 = down)
//   tilt.hasSensor()       -> true once real sensor data arrived
//   tilt.problem()         -> why there's no sensor ('Tilt needs the https link', ...) or null
//   tilt.isFlat()          -> true when the phone lies flat (down can't be read well)
//   tilt.turnBy(rad)       // fallback only: turn the virtual down
//   tilt.update(dtMs)      // call every frame (keyboard fallback)
//   tilt.destroy()
//
// Two sources, whichever the phone gives: 'deviceorientation' (angles, preferred) and
// 'devicemotion' (gravity vector). Phones only send them on https pages (ngrok) or localhost.

const KEY_TURN = 4.5; // rad/s with the keyboard: faster than the leaky ball spins
// Left / right move the water (sitting at the bottom) left / right: angles grow clockwise on screen.
const KEYS = { ArrowLeft: 1, ArrowRight: -1, a: 1, q: 1, d: -1 };
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function createTilt() {
  let angle = Math.PI / 2;
  let source = null; // 'orientation' | 'motion' once data arrived
  let flat = false;
  let denied = false;
  const keys = new Set();

  // x right, y down, in the phone's own frame → screen (turned if the screen is in landscape).
  function setDown(x, y, from) {
    if (source === 'orientation' && from === 'motion') return; // orientation wins when both work
    source = from;
    const a = (-screenAngle() * Math.PI) / 180;
    const sx = x * Math.cos(a) - y * Math.sin(a);
    const sy = x * Math.sin(a) + y * Math.cos(a);
    flat = Math.hypot(sx, sy) < 0.25;
    if (!flat) angle = Math.atan2(sy, sx); // flat: keep the last good direction
  }

  function onOrientation(e) {
    if (e.beta == null || e.gamma == null) return; // laptops send one empty event
    const b = (e.beta * Math.PI) / 180;
    const g = (e.gamma * Math.PI) / 180;
    // Gravity seen from the phone (W3C angles), projected on the screen.
    setDown(Math.cos(b) * Math.sin(g), Math.sin(b), 'orientation');
  }

  function onMotion(e) {
    const acc = e.accelerationIncludingGravity;
    if (!acc || acc.x == null || acc.y == null) return;
    // The sensor measures the push against gravity (phone y axis points up); iPhones report it
    // the other way round. Scaled to about 1 = full gravity.
    const k = (IOS ? 1 : -1) / 9.81;
    setDown(acc.x * k, -acc.y * k, 'motion');
  }

  function onKeyDown(e) {
    if (KEYS[e.key]) {
      keys.add(e.key);
      e.preventDefault();
    }
  }
  function onKeyUp(e) {
    keys.delete(e.key);
  }

  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('devicemotion', onMotion);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    async enable() {
      // iPhone: sensor access needs a permission asked from a tap.
      for (const E of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) {
        if (E && typeof E.requestPermission === 'function') {
          try {
            if ((await E.requestPermission()) !== 'granted') denied = true;
          } catch {
            denied = true;
          }
        }
      }
    },
    getDownAngle: () => angle,
    hasSensor: () => source !== null,
    problem() {
      if (source) return null;
      if (!window.isSecureContext) return 'Tilt needs the https (ngrok) link';
      if (denied) return 'Motion access refused (reload and tap Allow)';
      if (!window.DeviceOrientationEvent && !window.DeviceMotionEvent) return 'No tilt sensor in this browser';
      return 'No tilt sensor';
    },
    isFlat: () => source !== null && flat,
    turnBy(rad) {
      if (!source) angle += rad;
    },
    update(dtMs) {
      if (source) return;
      for (const k of keys) angle += KEYS[k] * KEY_TURN * (dtMs / 1000);
    },
    destroy() {
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
  };
}

function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  return typeof window.orientation === 'number' ? window.orientation : 0;
}
