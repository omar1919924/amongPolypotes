// Badge tokens: the short code printed as a QR on each player's badge.
// Different from the playerId, which stays private.

import { randomBytes } from 'node:crypto';

// 12 hex characters, e.g. "a3f09c12be47". Retries if `isTaken` says it's already used.
export function newToken(isTaken = () => false) {
  let token;
  do {
    token = randomBytes(6).toString('hex');
  } while (isTaken(token));
  return token;
}