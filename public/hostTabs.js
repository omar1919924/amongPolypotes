// Tabs and player lists shared by the host page's lobby view and game view.

// Makes the tab buttons inside `root` switch between the panels inside `root` only,
// so the lobby tabs and the game tabs don't hide each other's lists.
export function initTabs(root) {
  const tabs = root.querySelectorAll('[data-tab]');
  const panels = root.querySelectorAll('[data-panel]');
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      for (const t of tabs) t.setAttribute('aria-selected', String(t === tab));
      for (const panel of panels) panel.hidden = panel.dataset.panel !== tab.dataset.tab;
    });
  }
}

// Fills the list with one <li> per item. `fillRow(li, item)` puts the content in;
// use textContent for names, so a name can't inject HTML.
export function fillList(id, items, fillRow, emptyText) {
  const list = document.getElementById(id);
  const rows = items.map((item) => {
    const li = document.createElement('li');
    fillRow(li, item);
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

export function setCount(id, n) {
  document.getElementById(id).textContent = n;
}
