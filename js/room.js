import { db }                                              from './firebase-config.js';
import { WalkieTalkie }                                    from './webrtc.js';
import { MorseInput, getMorseTable, decodeMorse, renderSequence } from './morse.js';
import { ref, push, onChildAdded }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';

// ── URL params ───────────────────────────────────────
const params   = new URLSearchParams(location.search);
const roomCode = params.get('room');
const nick     = params.get('nick');
if (!roomCode || !nick) location.href = 'index.html';

const userId   = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const joinedAt = Date.now();

// ── DOM ─────────────────────────────────────────────
const $ = id => document.getElementById(id);

const roomCodeEl    = $('roomCode');
const memberListEl  = $('memberList');
const talkingStatus = $('talkingStatus');
const modeWalkie    = $('modeWalkie');
const modeMorse     = $('modeMorse');
const morseSeqArea  = $('morseSeqArea');
const morseDisplay  = $('morseDisplay');
const morseLetter   = $('morseLetter');
const mainBtn       = $('mainBtn');
const mainBtnIcon   = $('mainBtnIcon');
const mainBtnText   = $('mainBtnText');
const guideSection  = $('guideSection');
const morseGuideBtn = $('morseGuideBtn');
const guidePanel    = $('guidePanel');
const morseTableEl  = $('morseTable');
const receivedText  = $('receivedText');
const receivedClear = $('receivedClear');

roomCodeEl.textContent = roomCode;

// ── Mode ─────────────────────────────────────────────
let mode = 'walkie';

modeWalkie.addEventListener('click', () => switchMode('walkie'));
modeMorse.addEventListener('click',  () => switchMode('morse'));

function switchMode(next) {
  if (mode === next) return;
  mode = next;

  modeWalkie.classList.toggle('active', next === 'walkie');
  modeMorse.classList.toggle('active',  next === 'morse');

  const isMorse = next === 'morse';
  morseSeqArea.classList.toggle('hidden', !isMorse);
  guideSection.classList.toggle('hidden', !isMorse);

  if (isMorse) {
    mainBtn.className   = 'main-btn tap-btn';
    mainBtnIcon.textContent = '·−';
    mainBtnText.textContent = '탭해서 모스부호 입력';
    detachPTT();
    attachTAP();
  } else {
    mainBtn.className   = 'main-btn ptt-btn';
    mainBtnIcon.textContent = '🎙️';
    mainBtnText.textContent = '누르는 동안 말하기';
    detachTAP();
    attachPTT();
    closeGuide();
  }

  morseInput.reset();
  talkingStatus.classList.remove('active');
  talkingStatus.textContent = '대기중 · · ·';
}

// ── Morse guide ──────────────────────────────────────
let guideOpen = false;

morseGuideBtn.addEventListener('click', () => {
  guideOpen = !guideOpen;
  guidePanel.classList.toggle('hidden', !guideOpen);
  morseGuideBtn.classList.toggle('open', guideOpen);
  morseGuideBtn.textContent = guideOpen ? '모스부호 안내 ▴' : '모스부호 안내 ▾';
});

function closeGuide() {
  guideOpen = false;
  guidePanel.classList.add('hidden');
  morseGuideBtn.classList.remove('open');
  morseGuideBtn.textContent = '모스부호 안내 ▾';
}

// Build morse table (A-Z, 0-9 separate groups)
(function buildTable() {
  const table   = getMorseTable();
  const letters = Object.entries(table).filter(([, ch]) => /[A-Z]/.test(ch));
  const numbers = Object.entries(table).filter(([, ch]) => /[0-9]/.test(ch));

  const renderGroup = (title, entries) =>
    `<div class="guide-group-title">${title}</div>
     <div class="guide-group">
       ${entries.map(([code, ch]) =>
         `<div class="morse-entry">
            <span class="morse-char">${ch}</span>
            <span class="morse-code">${renderSequence(code)}</span>
          </div>`
       ).join('')}
     </div>`;

  morseTableEl.innerHTML =
    renderGroup('A — Z', letters) + renderGroup('0 — 9', numbers);
})();

// ── Received display ─────────────────────────────────
// { letter, isMe }
let receivedLetters = [];

function renderReceived() {
  if (!receivedLetters.length) {
    receivedText.innerHTML = '<span class="received-empty">메시지가 없어요</span>';
    return;
  }
  receivedText.innerHTML = receivedLetters
    .map((item, i) => {
      const isNew   = i === receivedLetters.length - 1;
      const cls     = `${item.isMe ? 'letter-me' : 'letter-other'} ${isNew ? 'letter-new' : ''}`;
      return `<span class="${cls.trim()}">${item.letter}</span>`;
    })
    .join('');
}

receivedClear.addEventListener('click', () => {
  receivedLetters = [];
  renderReceived();
});

// ── Morse input ──────────────────────────────────────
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
    morseLetter.textContent  = letter ?? '?';
    morseLetter.classList.toggle('valid', !!letter);
  },
  onLetter(letter) {
    push(morseRef, { from: userId, nick, letter, ts: Date.now() });
    morseDisplay.textContent = '';
    morseLetter.textContent  = '';
    morseLetter.classList.remove('valid');
  },
});

// Listen for all morse messages (own + others)
onChildAdded(morseRef, snap => {
  const data = snap.val();
  if (!data) return;
  if ((data.ts || 0) < joinedAt - 2000) return;

  receivedLetters.push({ letter: data.letter, isMe: data.from === userId });
  if (receivedLetters.length > 80) receivedLetters.shift();
  renderReceived();
});

// ── TAP handlers ─────────────────────────────────────
function tapDown(e) {
  e.preventDefault();
  mainBtn.classList.add('tapping');
  morseInput.pressDown();
}
function tapUp(e) {
  e.preventDefault();
  mainBtn.classList.remove('tapping');
  morseInput.pressUp();
}

function attachTAP() {
  mainBtn.addEventListener('mousedown',  tapDown);
  mainBtn.addEventListener('mouseup',    tapUp);
  mainBtn.addEventListener('mouseleave', tapUp);
  mainBtn.addEventListener('touchstart', tapDown, { passive: false });
  mainBtn.addEventListener('touchend',   tapUp,   { passive: false });
}
function detachTAP() {
  mainBtn.removeEventListener('mousedown',  tapDown);
  mainBtn.removeEventListener('mouseup',    tapUp);
  mainBtn.removeEventListener('mouseleave', tapUp);
  mainBtn.removeEventListener('touchstart', tapDown);
  mainBtn.removeEventListener('touchend',   tapUp);
}

// ── PTT handlers ─────────────────────────────────────
function pttDown(e) {
  e.preventDefault();
  wt.startTalking();
  mainBtn.classList.add('active');
  talkingStatus.textContent = '내가 말하는 중 · · ·';
  talkingStatus.classList.add('active');
}
function pttUp() {
  wt.stopTalking();
  mainBtn.classList.remove('active');
  talkingStatus.textContent = '대기중 · · ·';
  talkingStatus.classList.remove('active');
}

function attachPTT() {
  mainBtn.addEventListener('mousedown',  pttDown);
  mainBtn.addEventListener('mouseup',    pttUp);
  mainBtn.addEventListener('mouseleave', pttUp);
  mainBtn.addEventListener('touchstart', pttDown, { passive: false });
  mainBtn.addEventListener('touchend',   pttUp,   { passive: false });
}
function detachPTT() {
  mainBtn.removeEventListener('mousedown',  pttDown);
  mainBtn.removeEventListener('mouseup',    pttUp);
  mainBtn.removeEventListener('mouseleave', pttUp);
  mainBtn.removeEventListener('touchstart', pttDown);
  mainBtn.removeEventListener('touchend',   pttUp);
}

// Default mode is walkie — attach PTT on load
attachPTT();

// ── WalkieTalkie ─────────────────────────────────────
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

wt.init().catch(() => {
  mainBtn.replaceWith(
    Object.assign(document.createElement('div'), {
      className: 'error-box',
      innerHTML:
        '마이크 권한이 필요합니다.<br>브라우저 주소창의 자물쇠 🔒 를 눌러<br>마이크를 허용해주세요.',
    })
  );
});
