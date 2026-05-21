const MORSE_TO_CHAR = {
  '.-':   'A', '-...': 'B', '-.-.': 'C', '-..':  'D', '.':    'E',
  '..-.': 'F', '--.':  'G', '....': 'H', '..':   'I', '.---': 'J',
  '-.-':  'K', '.-..': 'L', '--':   'M', '-.':   'N', '---':  'O',
  '.--.': 'P', '--.-': 'Q', '.-.':  'R', '...':  'S', '-':    'T',
  '..-':  'U', '...-': 'V', '.--':  'W', '-..-': 'X', '-.--': 'Y',
  '--..': 'Z',
  '-----': '0', '.----': '1', '..---': '2', '...--': '3', '....-': '4',
  '.....': '5', '-....': '6', '--...': '7', '---..': '8', '----.': '9',
};

export const CHAR_TO_MORSE = Object.fromEntries(
  Object.entries(MORSE_TO_CHAR).map(([code, ch]) => [ch, code])
);

export function decodeMorse(code) {
  return MORSE_TO_CHAR[code] || null;
}

export function getMorseTable() {
  return MORSE_TO_CHAR;
}

// Renders a morse sequence with · and − symbols
export function renderSequence(seq) {
  return seq.replace(/\./g, '·').replace(/-/g, '−');
}

export class MorseInput {
  constructor({ onLetter, onUpdate }) {
    this.onLetter  = onLetter;
    this.onUpdate  = onUpdate;
    this.sequence  = '';
    this.timer     = null;
    this.pressAt   = 0;

    // Tap shorter than DOT_MS → dot; longer → dash
    this.DOT_MS    = 200;
    // Silence after last tap → commit letter
    this.COMMIT_MS = 800;
  }

  pressDown() {
    this.pressAt = Date.now();
    // Cancel any pending commit while still tapping
    clearTimeout(this.timer);
  }

  pressUp() {
    const duration = Date.now() - this.pressAt;
    const symbol   = duration < this.DOT_MS ? '.' : '-';
    this.sequence += symbol;
    this.onUpdate(this.sequence);
    this._scheduleCommit();
  }

  _scheduleCommit() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const letter = decodeMorse(this.sequence);
      if (letter) this.onLetter(letter);
      this.sequence = '';
      this.onUpdate('');
    }, this.COMMIT_MS);
  }

  reset() {
    clearTimeout(this.timer);
    this.sequence = '';
    this.onUpdate('');
  }
}
