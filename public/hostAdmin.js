// K3: the host's "Badges & printing" panel: add badges, replace them all, and open the printable
// sheets (badges, mission codes) in a new tab. K4: download a backup file and restore it.
// All of it goes through the host code on the server.

const countEl = document.getElementById('count-badges');
const hintEl = document.getElementById('badges-hint');
const addForm = document.getElementById('badges-add-form');
const addCount = document.getElementById('badges-add-count');
const replaceForm = document.getElementById('badges-replace-form');
const replaceCount = document.getElementById('badges-replace-count');
const replaceCode = document.getElementById('badges-replace-code');
const kitForm = document.getElementById('kit-restore-form');
const kitFile = document.getElementById('kit-file');
const kitCode = document.getElementById('kit-code');

// payload: { count, editable } (editable = lobby only).
export function renderHostBadges({ count, editable }) {
  countEl.textContent = count;
  for (const el of [...addForm.elements, ...replaceForm.elements, ...kitForm.elements]) el.disabled = !editable;
  hintEl.textContent = editable
    ? `${count} badges. "Add" keeps the badges you already printed; "Replace" makes all new ones.`
    : 'Locked during a game: end the game to add or replace badges. Printing still works.';
  if (!replaceCount.value) replaceCount.value = count;
}

// ctx = { socket, getCode(): the host code, say(text): shows a line in the status bar }.
export function initHostAdmin({ socket, getCode, say }) {
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const count = Number(addCount.value);
    say('Adding badges…');
    socket.emit('add_badges', { code: getCode(), count }, (res) => {
      say(res.ok ? `${res.added} badges added: ${res.total} in total. Print them, the old ones still work.` : `Refused: ${res.error}`);
    });
  });

  // Replacing throws the printed badges away: the host code is typed again, like End game.
  replaceForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const count = Number(replaceCount.value);
    say('Replacing all badges…');
    socket.emit('replace_badges', { code: replaceCode.value.trim(), count }, (res) => {
      replaceCode.value = '';
      say(
        res.ok
          ? `All badges replaced (${res.total} new ones). Print them: players scan a new badge.`
          : `Refused: ${res.error}`,
      );
    });
  });

  // K4: the backup file (badges, mission codes + rooms, settings).
  document.getElementById('kit-download').addEventListener('click', () => {
    socket.emit('export_kit', { code: getCode() }, (res) => {
      if (!res.ok) return say(`Refused: ${res.error}`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(res.kit, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `amongpolypotes-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
      say('Backup downloaded. Keep the file somewhere safe.');
    });
  });

  kitForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    let kit;
    try {
      kit = JSON.parse(await kitFile.files[0].text());
    } catch {
      return say('Refused: this file is not a backup (it is not valid JSON)');
    }
    say('Restoring the backup…');
    socket.emit('import_kit', { code: kitCode.value.trim(), kit }, (res) => {
      kitCode.value = '';
      say(
        res.ok
          ? `Backup restored: ${res.badges} badges, ${res.missions} mission codes. Players scan their badge again.`
          : `Refused: ${res.error}`,
      );
    });
  });

  document.getElementById('print-badges').addEventListener('click', () =>
    printSheet(socket, getCode, say, 'get_badge_sheet', 'badges'),
  );
  document.getElementById('print-missions').addEventListener('click', () =>
    printSheet(socket, getCode, say, 'get_mission_sheet', 'mission-codes'),
  );
}

// The tab is opened right now, in the click (browsers block pop-ups opened later), then filled with
// the sheet when the server answers. If pop-ups are blocked the sheet is downloaded instead.
function printSheet(socket, getCode, say, event, name) {
  const tab = window.open('', '_blank');
  say('Preparing the sheet…');
  socket.emit(event, { code: getCode() }, (res) => {
    if (!res.ok) {
      tab?.close();
      say(`Refused: ${res.error}`);
      return;
    }
    const url = URL.createObjectURL(new Blob([res.html], { type: 'text/html' }));
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    if (tab) {
      tab.location.href = url;
      say(`${res.count} cards opened in a new tab: print it there (Ctrl+P).`);
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = `amongpolypotes-${name}.html`;
      a.click();
      say(`Pop-ups are blocked: the sheet was downloaded. Open that file and print it (Ctrl+P).`);
    }
  });
}
