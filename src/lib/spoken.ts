/**
 * Turns spoken numbers into digits, for what speech recognition hands back:
 * "twelve fifty on lunch" -> "12.50 on lunch", "twenty five dollars and forty cents" -> "25.40",
 * "a hundred and twenty" -> "120". Digits already there are left alone.
 */
const UNITS: Record<string, number> = {
  zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const isNumWord = (w: string) => w in UNITS || w in TENS || w === 'hundred' || w === 'thousand';

/** Reads number words from tokens[i]; returns the value and how many tokens it used. */
function readNumber(tokens: string[], i: number): { value: number; used: number } | null {
  let total = 0;
  let current = 0;
  let used = 0;
  let any = false;
  for (let j = i; j < tokens.length; j++) {
    const w = tokens[j];
    if ((w === 'a' || w === 'an') && !(tokens[j + 1] === 'hundred' || tokens[j + 1] === 'thousand')) break;
    const below = current % 100; // what is already said under a hundred
    // English grammar: "twenty five" is one number; "twelve fifty" and "seven ninety nine" are two.
    if (w in UNITS && (below === 0 || (below >= 20 && below % 10 === 0 && UNITS[w] < 10))) current += UNITS[w];
    else if (w in TENS && below === 0) current += TENS[w];
    else if (w === 'hundred') current = (current || 1) * 100;
    else if (w === 'thousand') {
      total += (current || 1) * 1000;
      current = 0;
    } else if (w === 'and' && any && j + 1 < tokens.length && isNumWord(tokens[j + 1]) && tokens[j + 1] !== 'a') {
      // "a hundred and twenty"
    } else break;
    any = true;
    used = j - i + 1;
  }
  return any ? { value: total + current, used } : null;
}

export function spokenToDigits(text: string): string {
  const tokens = text.toLowerCase().replace(/[,]/g, ' ').split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    const n = readNumber(tokens, i);
    if (!n) {
      out.push(tokens[i]);
      i++;
      continue;
    }
    let j = i + n.used;
    let value = String(n.value);
    // "twelve dollars and fifty cents", "twelve dollars fifty", "twelve fifty"
    const dollarWord = tokens[j] === 'dollars' || tokens[j] === 'dollar' || tokens[j] === 'bucks';
    if (dollarWord) j++;
    let k = j;
    if (tokens[k] === 'and') k++;
    const cents = readNumber(tokens, k);
    const afterCents = cents ? k + cents.used : k;
    const centsWord = tokens[afterCents] === 'cents' || tokens[afterCents] === 'cent';
    if (cents && cents.value < 100 && (centsWord || (!dollarWord && cents.value >= 10) || dollarWord)) {
      value = `${n.value}.${String(cents.value).padStart(2, '0')}`;
      j = afterCents + (centsWord ? 1 : 0);
    }
    out.push(value);
    i = j;
  }
  return out.join(' ');
}
