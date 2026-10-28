// Badge check-in status on the player's page: "scan a badge" until they do, then "ready".

const badgeEl = document.getElementById('badge');
const msgEl = document.getElementById('badge-msg');
const errorEl = document.getElementById('badge-error');

// badgeNumber: null = not scanned yet, a number = this player's badge.
export function showBadgeStatus(badgeNumber) {
  badgeEl.hidden = false;
  errorEl.textContent = '';
  if (badgeNumber) {
    badgeEl.dataset.ready = 'yes';
    msgEl.textContent = `Badge #${badgeNumber} is yours. You're ready ✅`;
  } else {
    badgeEl.dataset.ready = 'no';
    msgEl.textContent = 'Get a badge from the host, then scan it with the camera';
  }
}

export function showBadgeError(message) {
  errorEl.textContent = message;
}
