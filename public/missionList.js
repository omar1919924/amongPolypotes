// I4: "My missions": the player's own list, each with where its QR code is.
// The imposter gets a fake list that looks the same.

const sectionEl = document.getElementById('missions');
const listEl = document.getElementById('mission-list');

let missions = []; // [{ id, title, major, location, done }]
let highlightId = null; // a mission just added (I7), shown highlighted

// list: [{ id, title, major, location, done }]
export function showMissions(list) {
  missions = list;
  render();
}

export function setMissionsVisible(visible) {
  sectionEl.hidden = !visible;
}

// I7: highlight a newly added mission (the list itself arrives right after).
export function highlightMission(id) {
  highlightId = id;
  render();
}

function render() {
  listEl.replaceChildren(
    ...missions.map((m) => {
      const li = document.createElement('li');
      li.className = 'mission';
      li.dataset.done = m.done ? 'yes' : 'no';
      if (m.id === highlightId && !m.done) li.classList.add('new');
      const check = document.createElement('span');
      check.className = 'mission-check';
      check.textContent = m.done ? '✅' : '⬜';
      const text = document.createElement('span');
      text.className = 'mission-text';
      const title = document.createElement('b');
      title.textContent = m.title;
      const info = document.createElement('small');
      info.textContent = `${m.major} · 📍 ${m.location}`;
      text.append(title, info);
      li.append(check, text);
      return li;
    }),
  );
}
