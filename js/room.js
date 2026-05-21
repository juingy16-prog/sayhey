import { db }                              from './firebase-config.js';
import { WalkieTalkie }                    from './webrtc.js';
import { MorseInput, getMorseTable, decodeMorse, renderSequence } from './morse.js';
import {
  ref, push, onChildAdded
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';

// ── URL params ────────────────────────────────────────
const params   = new URLSearchParams(location.search);
const roomCode = params.get('room');
const nick     = params.get('nick');

if (!roomCode || !nick) {
  location.href = 'index.html';
}

// Unique ID for this session
const userId   = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const joinedAt = Date.now();

// ── DOM refs ──────────────────────────────────────────
const $  = id => document.getElementById(id);

const roomCodeEl    = $('roomCode');
const memberListEl  = $('memberList');
const talkingStatus = $('talkingStatus');
const pttBtn        = $('pttBtn');
const modeWalkie    = $('modeWalkie');
const modeMorse     = $('modeMorse');
const walkiePanel   = $('walkiePanel');
const morsePanel    = $('morsePanel');
const morseDisplay  = $('morseDisplay');
const morseLetter   = $('morseLetter');
const receivedText  = $('receivedText');
const receivedClear = $('receivedClear');
const morseTapBtn   = $('morseTapBtn');
const morseGuideBtn = $('morseGuideBtn');
const morseModal    = $('morseModal');
const modalClose    = $('modalClose');
const morseTableEl  = $('morseTable');

roomCodeEl.textContent = roomCode;

// ── Mode toggle ───────────────────────────────────────
let mode = 'walkie';

modeWalkie.addEventListener('click', () => switchMode('walkie'));
modeMorse.addEventListener('click',  () => switchMode('morse'));

function switchMode(next) {
  mode = next;
  modeWalkie.classList.toggle('active', next === 'walkie');
  modeMorse.classList.toggle('active',  next === 'morse');
  walkiePanel.classList.toggle('hidden', next !== 'walkie');
  morsePanel.classList.toggle('hidden',  next !== 'morse');
  morseInput.reset();
}

// ── Morse guide modal ─────────────────────────────────
morseGuideBtn.addEventListener('click', () => morseModal.classList.remove('hidden'));
modalClose.addEventListener('click',    () => morseModal.classList.add('hidden'));
morseModal.addEventListener('click', e => {
  if (e.target === morseModal) morseModal.classList.add('hidden');
});

// Build the code table
(function buildTable() {
  const table   = getMorseTable();
  const entries = Object.entries(table);
  morseTableEl.innerHTML = entries.map(([code, ch]) =>
    `<div class="morse-entry">
       <span class="morse-char">${ch}</span>
       <span class="morse-code">${renderSequence(code)}</span>
     </div>`
  ).join('');
})();

// ── Morse code input ──────────────────────────────────
const morseRef = ref(db, `rooms/${roomCode}/morse`);

const morseInput = new MorseInput({
  onUpdate(seq) {
    if (!seq) {
      morseDisplay.textContent = '';
      morseLetter.textContent  = '';
      morseLetter.classList.remove('valid');
      return;
    }
    morseDisplay.textContent = renderSequence(seq);
    const letter = decodeMorse(seq);
    morseLetter.textContent  = letter || '?';
    morseLetter.classList.toggle('valid', !!letter);
  },

  onLetter(letter) {
    push(morseRef, { from: userId, nick, letter, ts: Date.now() });
    morseDisplay.textContent = '';
    morseLetter.textContent  = '';
    morseLetter.classList.remove('valid');
  },
});

// TAP button — support both mouse and touch
function tapDown(e) { e.preventDefault(); morseTapBtn.classList.add('tapping'); morseInput.pressDown(); }
function tapUp(e)   { e.preventDefault(); morseTapBtn.classList.remove('tapping'); morseInput.pressUp(); }

morseTapBtn.addEventListener('mousedown',  tapDown);
morseTapBtn.addEventListener('mouseup',    tapUp);
morseTapBtn.addEventListener('mouseleave', tapUp);
morseTapBtn.addEventListener('touchstart', tapDown, { passive: false });
morseTapBtn.addEventListener('touchend',   tapUp,   { passive: false });

// ── Morse receive ─────────────────────────────────────
let receivedLetters = [];

onChildAdded(morseRef, snap => {
  const data = snap.val();
  if (!data) return;
  if (data.from === userId) return;          // own echo
  if ((data.ts || 0) < joinedAt - 2000) return; // old messages

  receivedLetters.push(data.letter);
  if (receivedLetters.length > 60) receivedLetters.shift();
  renderReceived();
});

function renderReceived() {
  receivedText.innerHTML = receivedLetters
    .map((ch, i) => {
      const isNew = i === receivedLetters.length - 1;
      return `<span class="${isNew ? 'letter-new' : ''}">${ch}</span>`;
    })
    .join('');
}

receivedClear.addEventListener('click', () => {
  receivedLetters = [];
  receivedText.innerHTML = '';
});

// ── PTT ───────────────────────────────────────────────
function startTalking() {
  wt.startTalking();
  pttBtn.classList.add('active');
  talkingStatus.textContent = '내가 말하는 중 · · ·';
  talkingStatus.classList.add('active');
}

function stopTalking() {
  wt.stopTalking();
  pttBtn.classList.remove('active');
  talkingStatus.textContent = '대기중 · · ·';
  talkingStatus.classList.remove('active');
}

function pttDown(e) { e.preventDefault(); startTalking(); }
function pttUp(e)   { stopTalking(); }

pttBtn.addEventListener('mousedown',  pttDown);
pttBtn.addEventListener('mouseup',    pttUp);
pttBtn.addEventListener('mouseleave', pttUp);
pttBtn.addEventListener('touchstart', pttDown, { passive: false });
pttBtn.addEventListener('touchend',   pttUp,   { passive: false });

// ── WalkieTalkie init ─────────────────────────────────
const wt = new WalkieTalkie({
  roomCode,
  userId,
  nick,

  onMembersChange(members) {
    memberListEl.innerHTML = Object.entries(members)
      .map(([id, m]) =>
        `<div class="member ${id === userId ? 'me' : ''}" id="m-${id}">${m.nick}</div>`
      )
      .join('');
  },

  onTalkingChange(talkerId, isTalking, talkNick) {
    const el = document.getElementById(`m-${talkerId}`);
    if (el) el.classList.toggle('talking', isTalking);

    if (talkerId !== userId) {
      talkingStatus.textContent = isTalking
        ? `${talkNick || '???'} 말하는 중 · · ·`
        : '대기중 · · ·';
      talkingStatus.classList.toggle('active', isTalking);
    }
  },
});

wt.init().catch(err => {
  console.error(err);
  walkiePanel.innerHTML = `
    <div class="error-box">
      마이크 권한이 필요합니다.<br>
      브라우저 주소창의 자물쇠 아이콘을 클릭해<br>
      마이크를 허용해주세요.
    </div>`;
});
