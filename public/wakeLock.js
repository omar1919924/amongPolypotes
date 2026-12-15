// K1: keep the phone's screen on during a game. A phone that locks its screen drops the connection
// and misses meetings and kills. Uses the Screen Wake Lock API (Android Chrome, iOS 16.4+, needs
// https); where it isn't available nothing happens.

let wanted = false;
let lock = null;

export function keepScreenOn() {
  wanted = true;
  acquire();
}

export function releaseScreen() {
  wanted = false;
  const old = lock;
  lock = null;
  old?.release().catch(() => {});
}

async function acquire() {
  if (!wanted || lock || !navigator.wakeLock) return;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    if (!wanted) return sentinel.release().catch(() => {}); // released while we were asking
    lock = sentinel;
    // The browser drops the lock when the page is hidden: forget it so the next visible moment asks again.
    sentinel.addEventListener('release', () => {
      if (lock === sentinel) lock = null;
    });
  } catch {
    // refused (low battery, not https, tab hidden…): the game works without it
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') acquire();
});
