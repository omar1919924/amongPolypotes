// H3: the end-of-game screen. Full screen, above everything (even the death screen).
// Victory or defeat depends on this player's role; spectators just see who won.

const overEl = document.getElementById('game-over');
const titleEl = document.getElementById('game-over-title');
const winnerEl = document.getElementById('game-over-winner');
const reasonEl = document.getElementById('game-over-reason');
const imposterEl = document.getElementById('game-over-imposter');

// result: { winner: 'imposter' | 'crewmates', reason, imposterName }.
// role: 'imposter' | 'crewmate' | 'spectator' | null (unknown phone).
export function showGameOver({ winner, reason, imposterName }, role) {
  const imposterWon = winner === 'imposter';
  const inGame = role === 'imposter' || role === 'crewmate';
  const won = inGame && (role === 'imposter') === imposterWon;

  overEl.dataset.outcome = inGame ? (won ? 'victory' : 'defeat') : 'neutral';
  titleEl.textContent = inGame ? (won ? '🏆 Victory!' : '💀 Defeat') : '🏁 Game over';
  winnerEl.textContent = imposterWon ? 'The imposter wins' : 'The crewmates win';
  reasonEl.textContent = reason ?? '';
  imposterEl.textContent = role === 'imposter'
    ? 'You were the imposter'
    : imposterName ? `The imposter was ${imposterName}` : '';
  overEl.hidden = false;
}
