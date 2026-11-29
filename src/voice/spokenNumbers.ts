import { normalizeDigits } from '@/lib/transliterate';

const SINGLE_NUMBER_WORDS: Record<string, number> = {
  // English
  zero: 0, shoonya: 0, sifr: 0,
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  // Hindi Latin
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4,
  paanch: 5, panch: 5, chhe: 6, che: 6, chhah: 6,
  saat: 7, sat: 7, aath: 8, ath: 8, nau: 9,
  das: 10, gyarah: 11, barah: 12, terah: 13, chaudah: 14,
  pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19,
  bees: 20, bis: 20, pachis: 25, pachchis: 25, tees: 30, tis: 30,
  paitis: 35, chalis: 40, chaalis: 40, paitalis: 45,
  pachas: 50, pachaas: 50, saath: 60, sattar: 70,
  assi: 80, nabbe: 90,
  // Hindi Devanagari
  शून्य: 0, एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5,
  छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  ग्यारह: 11, बारह: 12, पंद्रह: 15, बीस: 20, पच्चीस: 25,
  तीस: 30, चालीस: 40, पचास: 50, साठ: 60, सत्तर: 70, अस्सी: 80, नब्बे: 90,
  // Kannada Latin
  sonne: 0, ondu: 1, eradu: 2, mooru: 3, muru: 3, naalku: 4, nalku: 4,
  aidu: 5, aaru: 6, elu: 7, yelu: 7, entu: 8, ombattu: 9,
  hattu: 10, hannondu: 11, hanneradu: 12, hadinaidu: 15,
  ippattu: 20, ippattaidu: 25, muvattu: 30, naalvattu: 40, nalvattu: 40,
  aivattu: 50, aravattu: 60, eppattu: 70, embattu: 80, tombattu: 90,
  innooru: 200, innuru: 200, munnooru: 300, munnuru: 300,
  naanooru: 400, naanuru: 400, ainooru: 500, ainuru: 500,
  // Kannada Script
  ಸೊನ್ನೆ: 0, ಒಂದು: 1, ಎರಡು: 2, ಮೂರು: 3, ನಾಲ್ಕು: 4, ಐದು: 5,
  ಆರು: 6, ಏಳು: 7, ಎಂಟು: 8, ಒಂಬತ್ತು: 9, ಹತ್ತು: 10,
  ಇಪ್ಪತ್ತು: 20, ಮೂವತ್ತು: 30, ನಲವತ್ತು: 40, ಐವತ್ತು: 50,
  ಅರವತ್ತು: 60, ಎಪ್ಪತ್ತು: 70, ಎಂಬತ್ತು: 80, ತೊಂಬತ್ತು: 90,
  ಇನ್ನೂರು: 200, ಮುನ್ನೂರು: 300, ನಾನೂರು: 400, ಐನೂರು: 500,
};

const MULTIPLIERS: Record<string, number> = {
  sau: 100, सौ: 100, nooru: 100, ನೂರು: 100, hundred: 100,
  hazaar: 1000, hazar: 1000, हज़ार: 1000, हजार: 1000, saavira: 1000, ಸಾವಿರ: 1000, thousand: 1000,
};

const FRACTIONAL_HUNDREDS: Record<string, number> = {
  dedh: 1.5, डेढ़: 1.5,
  dhai: 2.5, ढाई: 2.5,
  sawa: 1.25, सवा: 1.25,
};

/**
 * Replaces spoken number sequences inside text with numeric digits so downstream parsing
 * can treat digits and spoken numbers identically.
 * Examples:
 *  - "do sau assi" -> "280"
 *  - "dedh sau" -> "150"
 *  - "do kilo" -> "2 kilo"
 *  - "ಇನ್ನೂರು ಐವತ್ತು" -> "250"
 */
export function replaceSpokenNumbersWithDigits(raw: string): string {
  const normalized = normalizeDigits(raw).replace(/₹/g, ' ').replace(/,/g, '');
  const tokens = normalized.split(/(\s+)/);

  // Work over non-whitespace word positions
  const words: { idx: number; clean: string; rawToken: string }[] = [];
  tokens.forEach((tok, idx) => {
    if (!/^\s+$/.test(tok) && tok.length > 0) {
      const clean = tok.toLowerCase().replace(/[.,!?।:;()"']/g, '');
      words.push({ idx, clean, rawToken: tok });
    }
  });

  const isNumberWord = (w: string) =>
    w in SINGLE_NUMBER_WORDS || w in MULTIPLIERS || w in FRACTIONAL_HUNDREDS || /^\d+(\.\d+)?$/.test(w);

  let cursor = 0;
  while (cursor < words.length) {
    const w = words[cursor].clean;
    if (!isNumberWord(w)) {
      cursor += 1;
      continue;
    }

    // Gather contiguous number words
    let end = cursor;
    while (end < words.length && isNumberWord(words[end].clean)) {
      // Do not merge two independent standalone plain digits separated by space (e.g. "500 200")
      if (
        end > cursor &&
        /^\d+$/.test(words[end - 1].clean) &&
        /^\d+$/.test(words[end].clean)
      ) {
        break;
      }
      end += 1;
    }

    const seq = words.slice(cursor, end);
    const evaluated = evaluateNumberSequence(seq.map((s) => s.clean));
    if (evaluated !== null) {
      const firstTokenIdx = seq[0].idx;
      const lastTokenIdx = seq[seq.length - 1].idx;
      // Preserve trailing punctuation on last token if any
      const trailingPunct = seq[seq.length - 1].rawToken.match(/[.,!?।:;]+$/)?.[0] ?? '';
      tokens[firstTokenIdx] = String(evaluated) + trailingPunct;
      for (let k = firstTokenIdx + 1; k <= lastTokenIdx; k++) {
        tokens[k] = '';
      }
    }
    cursor = end;
  }

  return tokens.join('').replace(/\s+/g, ' ').trim();
}

function evaluateNumberSequence(seq: string[]): number | null {
  if (seq.length === 0) return null;
  if (seq.length === 1 && /^\d+(\.\d+)?$/.test(seq[0])) {
    return Number(seq[0]);
  }

  let total = 0;
  let current = 0;

  for (let i = 0; i < seq.length; i++) {
    const tok = seq[i];
    const next = seq[i + 1];

    if (tok in FRACTIONAL_HUNDREDS) {
      const factor = FRACTIONAL_HUNDREDS[tok];
      if (next && next in MULTIPLIERS) {
        total += Math.round(factor * MULTIPLIERS[next]);
        i += 1;
      } else {
        current += factor;
      }
      continue;
    }

    if (tok in MULTIPLIERS) {
      const mult = MULTIPLIERS[tok];
      current = (current === 0 ? 1 : current) * mult;
      total += current;
      current = 0;
      continue;
    }

    if (tok in SINGLE_NUMBER_WORDS) {
      current += SINGLE_NUMBER_WORDS[tok];
      continue;
    }

    if (/^\d+(\.\d+)?$/.test(tok)) {
      current += Number(tok);
      continue;
    }
  }

  const sum = total + current;
  return Number.isFinite(sum) ? sum : null;
}

/**
 * Extracts spoken digits for the Login "+91" phone input ("nau aath chaar paanch...").
 */
export function extractSpokenPhoneDigits(transcript: string): string {
  const normalized = normalizeDigits(transcript.toLowerCase());
  const rawParts = normalized.split(/[\s,.-]+/).filter(Boolean);
  let digits = '';

  for (const part of rawParts) {
    if (/^\d+$/.test(part)) {
      digits += part;
    } else if (part in SINGLE_NUMBER_WORDS && SINGLE_NUMBER_WORDS[part] <= 9) {
      digits += String(SINGLE_NUMBER_WORDS[part]);
    }
  }

  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}
