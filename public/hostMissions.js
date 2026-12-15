// I8: the host's "Mission locations" panel: one row per mission with the room where its QR code is
// stuck. Names + rooms only (the QR tokens never leave the server).

const listEl = document.getElementById('mission-locations');
const countEl = document.getElementById('count-missions');

const rows = new Map(); // missionId → { li, name, input, saved }

// missions: [{ id, major, title, location }]. onSave(id, text) → Promise<{ ok, location?, error? }>.
export function renderHostMissions(missions, onSave) {
  countEl.textContent = missions.length;
  for (const m of missions) {
    let row = rows.get(m.id);
    if (!row) {
      row = createRow(m, onSave);
      rows.set(m.id, row);
      listEl.append(row.li);
    }
    row.name.textContent = m.title;
    row.major.textContent = m.major;
    // Don't overwrite what the host is typing: only follow the server when the field has no edit in it.
    if (row.input.value === row.saved) row.input.value = m.location;
    row.saved = m.location;
  }
}

function createRow(m, onSave) {
  const li = document.createElement('li');
  const text = document.createElement('span');
  text.className = 'mission-name';
  const name = document.createElement('b');
  const major = document.createElement('small');
  text.append(name, major);

  const form = document.createElement('form');
  const field = document.createElement('span');
  field.className = 'term-field';
  const input = document.createElement('input');
  input.maxLength = 40;
  input.autocomplete = 'off';
  input.required = true;
  input.setAttribute('aria-label', `Location of ${m.title}`);
  field.append(input);
  const save = document.createElement('button');
  save.type = 'submit';
  save.textContent = 'Save';
  form.append(field, save);

  const row = { li, name, major, input, saved: '' };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    const res = await onSave(m.id, input.value);
    save.disabled = false;
    if (res.ok) {
      row.saved = res.location;
      input.value = res.location; // the server trims and cleans the text
    }
  });
  li.append(text, form);
  return row;
}
