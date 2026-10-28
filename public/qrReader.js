// Reads a QR code from the current frame of a <video>. Uses jsQR (loaded by /vendor/jsQR.js).

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

// Returns the QR code's text, or null if none is visible in this frame.
export function readQrFromVideo(videoEl) {
  const { videoWidth: w, videoHeight: h } = videoEl;
  if (!w || !h) return null; // video not ready yet

  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(videoEl, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const code = window.jsQR(data, w, h, { inversionAttempts: 'dontInvert' });
  return code?.data || null;
}
