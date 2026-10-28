// Host view of the lobby: two tabs, "Waiting for scan" and "Ready".

const tabs = document.querySelectorAll('[data-tab]');
const panels = document.querySelectorAll('[data-panel]');

export function initTabs() {
  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab.dataset.tab));
  }
}

function selectTab(name) {
  for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
  for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
}

// lobby: { waiting: [{ name }], ready: [{ name, badgeNumber }] }
export function renderHostLobby({ waiting, ready }) {
  fillList('list-waiting', waiting, (p) => p.name, 'Nobody is waiting');
  fillList('list-ready', ready, (p) => `#${p.badgeNumber} — ${p.name}`, 'Nobody has scanned a badge yet');
  document.getElementById('count-waiting').textContent = waiting.length;
  document.getElementById('count-ready').textContent = ready.length;
}

function fillList(id, items, label, emptyText) {
  const list = document.getElementById(id);
  const rows = items.map((item) => {
    const li = document.createElement('li');
    li.textContent = label(item); // textContent, so a name can't inject HTML
    return li;
  });
  if (rows.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = emptyText;
    rows.push(li);
  }
  list.replaceChildren(...rows);
}
