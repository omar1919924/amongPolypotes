// The name form. Before joining: "Join". Once joined, in the lobby: pre-filled + "Change name"
// (to fix a typo). During a game: hidden (names are locked).

const form = document.getElementById('join-form');
const nameInput = document.getElementById('name');
const joinBtn = document.getElementById('join-btn');

export function initJoinForm(onSubmit) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (name) onSubmit(name);
  });
}

export function showJoined(name, { canChangeName }) {
  nameInput.value = name;
  joinBtn.textContent = 'Change name';
  form.hidden = !canChangeName;
}
