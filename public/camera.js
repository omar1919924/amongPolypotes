// Starts/stops the phone camera in a <video> element. Knows nothing about QR codes or the game.
// Browsers only allow the camera on HTTPS (or localhost) — on a phone, use the ngrok link.

let stream = null;

// Uses the back camera when there is one. Throws an Error with a readable message on failure.
export async function startCamera(videoEl) {
  if (!window.isSecureContext) {
    throw new Error('The camera needs HTTPS. Open the game with the https:// ngrok link.');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser cannot open the camera.');
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
  } catch (err) {
    throw new Error(explainCameraError(err));
  }

  videoEl.srcObject = stream;
  await videoEl.play();
}

export function stopCamera(videoEl) {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  if (videoEl) videoEl.srcObject = null;
}

function explainCameraError(err) {
  switch (err?.name) {
    case 'NotAllowedError':
      return 'Camera permission was refused. Allow it in the browser settings, then try again.';
    case 'NotFoundError':
      return 'No camera found on this device.';
    case 'NotReadableError':
      return 'The camera is busy (another app is using it).';
    default:
      return `Could not open the camera (${err?.name || err}).`;
  }
}
