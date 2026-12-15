// K2: the host's "Game settings" panel: one number field per setting (game length, kill cooldown, meeting
// times). The form is drawn from what the server sends (labels and ranges), so nothing is repeated here.

const listEl = document.getElementById('settings-fields');
const formEl = document.getElementById('settings-form');
const saveBtn = document.getElementById('settings-save');
const hintEl = document.getElementById('settings-hint');

const rows = new Map(); // key → { input, saved }
let onSaveHandler = null;

// payload: { fields: [{ key, label, min, max, value }], editable }.
// onSave(values: { key: number }) → Promise<{ ok, error? }>.
export function renderHostSettings({ fields, editable }, onSave) {
  onSaveHandler = onSave;
  for (const f of fields) {
    let row = rows.get(f.key);
    if (!row) {
      row = createRow(f);
      rows.set(f.key, row);
      listEl.append(row.li);
    }
    row.label.textContent = f.label;
    row.input.min = f.min;
    row.input.max = f.max;
    // Don't overwrite what the host is typing.
    if (row.input.value === String(row.saved ?? '')) row.input.value = f.value;
    row.saved = f.value;
    row.input.disabled = !editable;
  }
  saveBtn.disabled = !editable;
  hintEl.textContent = editable
    ? 'Changed in the lobby, used by the next game.'
    : 'Locked during a game: end the game to change them.';
}

function createRow(f) {
  const li = document.createElement('li');
  const label = document.createElement('span');
  const field = document.createElement('span');
  field.className = 'term-field';
  const input = document.createElement('input');
  input.type = 'number';
  input.step = 1;
  input.required = true;
  input.setAttribute('aria-label', f.label);
  field.append(input);
  li.append(label, field);
  return { li, label, input, saved: null };
}

formEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const values = {};
  for (const [key, row] of rows) values[key] = row.input.value === '' ? null : Number(row.input.value);
  saveBtn.disabled = true;
  const res = await onSaveHandler(values);
  saveBtn.disabled = false;
  if (res.ok) for (const row of rows.values()) row.saved = Number(row.input.value);
});
