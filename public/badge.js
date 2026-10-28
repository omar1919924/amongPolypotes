// Shows which printed badge this player should take (#1, #2, …),
// plus its QR code (temporary, for testing — the real badge is printed).

const badgeEl = document.getElementById('badge');
const numberEl = document.getElementById('badge-number');
const qrEl = document.getElementById('badge-qr');
const tokenEl = document.getElementById('badge-token');

export function showBadge({ badgeNumber, token, qrSvg }) {
  if (!badgeNumber) return;
  numberEl.textContent = `#${badgeNumber}`;
  tokenEl.textContent = token ?? '';
  // qrSvg is made by our own server from a hex token, so inserting it as markup is safe.
  qrEl.innerHTML = qrSvg ?? '';
  badgeEl.hidden = false;
}
