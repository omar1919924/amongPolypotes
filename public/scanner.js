// The scanner screen: Open/Close buttons + live camera video.
// While open, it looks for a QR code a few times per second; on the first one found,
// it closes the camera and calls `onScan(text)`.

import { startCamera, stopCamera } from './camera.js';
import { readQrFromVideo } from './qrReader.js';

const SCAN_EVERY_MS = 200; // ~5 tries per second: fast enough, easy on the battery

const sectionEl = document.getElementById('scanner');
const openBtn = document.getElementById('scan-open');
const closeBtn = document.getElementById('scan-close');
const videoEl = document.getElementById('scan-video');
const msgEl = document.getElementById('scan-msg');

let onScanCallback = () => {};
let timer = null;

export function initScanner({ onScan } = {}) {
  if (onScan) onScanCallback = onScan;
  openBtn.addEventListener('click', openScanner);
  closeBtn.addEventListener('click', closeScanner);
  // Free the camera if the page is hidden (phone locked, tab switched).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) closeScanner();
  });
}

// Shows or hides the whole scanner (hiding also turns the camera off).
export function setScannerVisible(visible) {
  if (!visible) closeScanner();
  sectionEl.hidden = !visible;
}

export async function openScanner() {
  msgEl.textContent = 'Opening camera…';
  openBtn.disabled = true;
  try {
    await startCamera(videoEl);
    videoEl.hidden = false;
    closeBtn.hidden = false;
    openBtn.hidden = true;
    msgEl.textContent = 'Point the camera at a badge';
    timer = setInterval(tryRead, SCAN_EVERY_MS);
  } catch (err) {
    msgEl.textContent = err.message;
  } finally {
    openBtn.disabled = false;
  }
}

function tryRead() {
  const text = readQrFromVideo(videoEl);
  if (!text) return;
  closeScanner();
  if (navigator.vibrate) navigator.vibrate(100); // small buzz so the player feels the scan
  onScanCallback(text);
}

function closeScanner() {
  clearInterval(timer);
  timer = null;
  stopCamera(videoEl);
  videoEl.hidden = true;
  closeBtn.hidden = true;
  openBtn.hidden = false;
  msgEl.textContent = '';
}
