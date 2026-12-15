// H3: the end-of-game screen. Full screen, above everything (even the death screen).
// Victory or defeat depends on this player's role; spectators just see who won.

const overEl = document.getElementById('game-over');
const titleEl = document.getElementById('game-over-title');
const winnerEl = document.getElementById('game-over-winner');
const reasonEl = document.getElementById('game-over-reason');
const imposterEl = document.getElementById('game-over-imposter');

// result: { winner: 'imposter' | 'crewmates', reason, imposterNames: [name] } (K6: one or more imposters).
// role: 'imposter' | 'crewmate' | 'spectator' | null (unknown phone).
export function showGameOver({ winner, reason, imposterNames = [] }, role) {
  const imposterWon = winner === 'imposter';
  const inGame = role === 'imposter' || role === 'crewmate';
  const won = inGame && (role === 'imposter') === imposterWon;

  overEl.dataset.outcome = inGame ? (won ? 'victory' : 'defeat') : 'neutral';
  titleEl.textContent = inGame ? (won ? '🏆 Victory!' : '💀 Defeat') : '🏁 Game over';
  const many = imposterNames.length > 1;
  winnerEl.textContent = imposterWon ? (many ? 'The imposters win' : 'The imposter wins') : 'The crewmates win';
  reasonEl.textContent = reason ?? '';
  const names = imposterNames.join(', ');
  imposterEl.textContent = many
    ? `The imposters were ${names}`
    : role === 'imposter'
      ? 'You were the imposter'
      : names ? `The imposter was ${names}` : '';
  overEl.hidden = false;
}
