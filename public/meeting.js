// J2/J3: the emergency button, the full-screen meeting with its public vote table, and the result.
// The server sends how many ms are left; we count down locally (like cooldown.js).
// Votes are public: under each living player, the names of who voted against them.

const btn = document.getElementById('meeting-btn');
const layer = document.getElementById('meeting');
const callerEl = document.getElementById('meeting-caller');
const timeEl = document.getElementById('meeting-time');
const countEl = document.getElementById('meeting-count');
const tableEl = document.getElementById('meeting-table');
const hintEl = document.getElementById('meeting-hint');
const resultEl = document.getElementById('meeting-result');
const resultTitleEl = document.getElementById('meeting-result-title');
const resultTextEl = document.getElementById('meeting-result-text');

const SKIP = 'skip';
const RESULT_MS = 6000; // how long the result stays on screen once the game resumed

const clock = (ms) => {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

let onVoteCb = () => {};

// onCall(): the player pressed the button and confirmed. onVote(target): target = badge number or 'skip'.
export function initMeeting({ onCall, onVote }) {
  onVoteCb = onVote;
  btn.addEventListener('click', () => {
    if (confirm('Call an emergency meeting? You can only do it once per game.')) onCall();
  });
}

// --- The button --------------------------------------------------------------

let buttonAllowed = false; // alive, in the game, no meeting on
let button = null; // { used, opensAt (local time) } once the server sent it
let buttonTimer = null;

// From the server: { inMs, used }. inMs = time before a meeting can be called (0 = now).
export function setMeetingButton({ inMs, used }) {
  button = { used, opensAt: Date.now() + inMs };
  renderButton();
}

export function setMeetingButtonVisible(visible) {
  buttonAllowed = visible;
  renderButton();
}

function renderButton() {
  clearInterval(buttonTimer);
  buttonTimer = null;
  btn.hidden = !(buttonAllowed && button);
  if (btn.hidden) return;
  const left = button.opensAt - Date.now();
  if (button.used) {
    btn.textContent = '🚨 Emergency meeting: already used';
    btn.disabled = true;
  } else if (left > 0) {
    btn.textContent = `🚨 Emergency meeting in ${clock(left)}`;
    btn.disabled = true;
    buttonTimer = setInterval(renderButton, 250);
  } else {
    btn.textContent = '🚨 Emergency meeting';
    btn.disabled = false;
  }
}

// --- The meeting screen ------------------------------------------------------

let info = null; // last meeting info from the server (see showMeeting)
let me = { badgeNumber: null, canVote: false };
let sending = false; // a vote is on its way to the server
let endsAt = 0;
let meetingTimer = null;

// info: { callerName, phase: 'voting' | 'reveal', leftMs, players: [{ name, badgeNumber }],
//         votes: [{ voter: { name, badgeNumber }, target: badgeNumber | 'skip' }], voted, total }.
// who: { badgeNumber, canVote } for this phone. Covers the page until hideMeeting().
export function showMeeting(meeting, who) {
  if (layer.hidden && navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  me = who;
  sending = false;
  resultEl.hidden = true;
  layer.hidden = false;
  update(meeting);
}

// A vote came in (meeting_votes) or the voting ended (meeting_reveal): same info, new state.
export function updateMeeting(meeting) {
  if (layer.hidden) return;
  update(meeting);
}

export function hideMeeting() {
  clearInterval(meetingTimer);
  meetingTimer = null;
  layer.hidden = true;
  info = null;
}

function update(meeting) {
  info = meeting;
  callerEl.textContent = `Called by ${meeting.callerName}`;
  countEl.textContent = `${meeting.voted} / ${meeting.total} voted`;
  endsAt = Date.now() + meeting.leftMs;
  clearInterval(meetingTimer);
  meetingTimer = setInterval(renderTime, 250);
  renderTime();
  renderTable();
}

function renderTime() {
  if (!info) return;
  const left = clock(endsAt - Date.now());
  timeEl.textContent = info.phase === 'reveal' ? `Votes are in. Result in ${left}` : `Voting ends in ${left}`;
}

// My vote, read from the public list (so it survives a reload): badge number, 'skip' or null.
function myVote() {
  return info.votes.find((v) => v.voter.badgeNumber === me.badgeNumber)?.target ?? null;
}

function renderTable() {
  const mine = myVote();
  const voting = info.phase === 'voting';
  const canVoteNow = voting && me.canVote && mine === null && !sending;
  const blocks = [
    ...info.players.map((p) => ({ key: p.badgeNumber, label: `#${p.badgeNumber} ${p.name}`, self: p.badgeNumber === me.badgeNumber })),
    { key: SKIP, label: 'Skip vote', self: false },
  ];
  tableEl.replaceChildren(
    ...blocks.map((b) => {
      const voters = info.votes.filter((v) => v.target === b.key).map((v) => v.voter.name);
      const block = document.createElement('div');
      block.className = 'vote-block';
      if (b.key === SKIP) block.classList.add('skip');
      if (mine !== null && mine === b.key) block.classList.add('mine');

      const head = document.createElement('div');
      head.className = 'vote-head';
      const name = document.createElement('b');
      name.textContent = b.self ? `${b.label} (you)` : b.label;
      const count = document.createElement('span');
      count.className = 'vote-count';
      count.textContent = voters.length ? `${voters.length}` : '';
      head.append(name, count);
      if (canVoteNow && !b.self) {
        const vote = document.createElement('button');
        vote.type = 'button';
        vote.textContent = b.key === SKIP ? 'Skip' : 'Vote';
        vote.addEventListener('click', () => castVote(b));
        head.append(vote);
      }

      const list = document.createElement('ul');
      list.className = 'vote-voters';
      for (const voter of voters) {
        const li = document.createElement('li');
        li.textContent = voter;
        list.append(li);
      }
      block.append(head, list);
      return block;
    }),
  );

  if (!me.canVote) hintEl.textContent = "You can't vote in this meeting";
  else if (!voting) hintEl.textContent = '';
  else if (mine === SKIP) hintEl.textContent = 'You skipped';
  else if (mine !== null) hintEl.textContent = 'Vote sent';
  else hintEl.textContent = 'Vote for who you think is the imposter';
}

function castVote(block) {
  const question = block.key === SKIP ? 'Skip your vote?' : `Vote against ${block.label}?`;
  if (!confirm(`${question} You can't change it.`)) return;
  sending = true;
  renderTable();
  onVoteCb(block.key, () => {
    sending = false; // refused: the buttons come back
    if (info) renderTable();
  });
}

// --- The result ---------------------------------------------------------------

// result: { ejectedName, ejectedBadge, wasImposter, impostersTotal, impostersLeft }. Shown a few seconds over the game.
let resultTimer = null;
export function showMeetingResult(result) {
  const { title, text } = resultText(result);
  resultTitleEl.textContent = title;
  resultTextEl.textContent = text;
  resultEl.dataset.imposter = result.wasImposter ? 'yes' : 'no';
  resultEl.hidden = false;
  clearTimeout(resultTimer);
  resultTimer = setTimeout(() => (resultEl.hidden = true), RESULT_MS);
}

export function hideMeetingResult() {
  clearTimeout(resultTimer);
  resultEl.hidden = true;
}

// K6: with several imposters, say how many are still out there (nothing extra with a single imposter).
function remaining({ impostersTotal, impostersLeft }) {
  if (!(impostersTotal > 1) || impostersLeft === undefined) return '';
  return impostersLeft === 1 ? ' 1 imposter remains.' : ` ${impostersLeft} imposters remain.`;
}

function resultText(result) {
  const { ejectedName, wasImposter } = result;
  if (!ejectedName) return { title: 'Nobody was ejected', text: `Tie or skipped. The game goes on.${remaining(result)}` };
  return {
    title: `${ejectedName} was ejected`,
    text: (wasImposter ? `${ejectedName} was the imposter!` : `${ejectedName} was not the imposter.`) + remaining(result),
  };
}

// Dead players don't take part: one line on their death screen during and after a meeting.
let deadLineTimer = null;
export function setDeadMeetingLine(text) {
  clearTimeout(deadLineTimer);
  for (const el of document.querySelectorAll('.meeting-line')) {
    el.textContent = text ?? '';
    el.hidden = !text;
  }
}

export function showDeadMeetingResult(result) {
  const { title, text } = resultText(result);
  setDeadMeetingLine(`🚨 ${title}. ${text}`);
  deadLineTimer = setTimeout(() => setDeadMeetingLine(null), RESULT_MS * 2);
}
