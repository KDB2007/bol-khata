import type { Customer } from '@/types/ledger';

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
  ळ: 'l', क़: 'k', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'd', ढ़: 'dh', फ़: 'f',
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u',
  ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॅ': 'e', 'ॉ': 'o',
};

const KANNADA_CONSONANTS: Record<string, string> = {
  ಕ: 'k', ಖ: 'kh', ಗ: 'g', ಘ: 'gh', ಙ: 'n',
  ಚ: 'ch', ಛ: 'chh', ಜ: 'j', ಝ: 'jh', ಞ: 'n',
  ಟ: 't', ಠ: 'th', ಡ: 'd', ಢ: 'dh', ಣ: 'n',
  ತ: 't', ಥ: 'th', ದ: 'd', ಧ: 'dh', ನ: 'n',
  ಪ: 'p', ಫ: 'ph', ಬ: 'b', ಭ: 'bh', ಮ: 'm',
  ಯ: 'y', ರ: 'r', ಱ: 'r', ಲ: 'l', ವ: 'v',
  ಶ: 'sh', ಷ: 'sh', ಸ: 's', ಹ: 'h', ಳ: 'l',
};

const KANNADA_VOWELS: Record<string, string> = {
  ಅ: 'a', ಆ: 'a', ಇ: 'i', ಈ: 'i', ಉ: 'u', ಊ: 'u',
  ಋ: 'ri', ಎ: 'e', ಏ: 'e', ಐ: 'ai', ಒ: 'o', ಓ: 'o', ಔ: 'au',
};

const KANNADA_MATRAS: Record<string, string> = {
  'ಾ': 'a', 'ಿ': 'i', 'ೀ': 'i', 'ು': 'u', 'ೂ': 'u',
  'ೃ': 'ri', 'ೆ': 'e', 'ೇ': 'e', 'ೈ': 'ai', 'ೊ': 'o', 'ೋ': 'o', 'ೌ': 'au',
};

const DIGIT_MAP: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4',
  '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
};

export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    out += DIGIT_MAP[ch] ?? ch;
  }
  return out;
}

/**
 * Transliterates Devanagari and Kannada words to normalized Latin for cross-script matching.
 */
export function transliterateToLatin(input: string): string {
  const normalized = normalizeDigits(input.trim().toLowerCase());
  const chars = Array.from(normalized);
  let result = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Handle nukta two-char consonant in Devanagari
    if (next === '़' && DEVANAGARI_CONSONANTS[ch + next]) {
      const base = DEVANAGARI_CONSONANTS[ch + next];
      const afterNukta = chars[i + 2];
      i += 1;
      if (afterNukta === '्') {
        result += base;
        i += 1;
      } else if (afterNukta && DEVANAGARI_MATRAS[afterNukta]) {
        result += base + DEVANAGARI_MATRAS[afterNukta];
        i += 1;
      } else {
        // Word-final schwa deletion in Hindi
        const isWordEnd = !afterNukta || /\s|[.,!?]/.test(afterNukta);
        result += isWordEnd ? base : base + 'a';
      }
      continue;
    }

    if (DEVANAGARI_CONSONANTS[ch]) {
      const base = DEVANAGARI_CONSONANTS[ch];
      if (next === '्') {
        result += base;
        i += 1;
      } else if (next && DEVANAGARI_MATRAS[next]) {
        result += base + DEVANAGARI_MATRAS[next];
        i += 1;
      } else {
        const isWordEnd = !next || /\s|[.,!?]/.test(next);
        result += isWordEnd ? base : base + 'a';
      }
      continue;
    }

    if (DEVANAGARI_VOWELS[ch]) {
      result += DEVANAGARI_VOWELS[ch];
      continue;
    }

    if (DEVANAGARI_MATRAS[ch]) {
      result += DEVANAGARI_MATRAS[ch];
      continue;
    }

    if (ch === 'ं' || ch === 'ँ') {
      result += 'n';
      continue;
    }

    if (ch === '्' || ch === 'ः') {
      continue;
    }

    if (KANNADA_CONSONANTS[ch]) {
      const base = KANNADA_CONSONANTS[ch];
      if (next === '್') {
        result += base;
        i += 1;
      } else if (next && KANNADA_MATRAS[next]) {
        result += base + KANNADA_MATRAS[next];
        i += 1;
      } else {
        result += base + 'a';
      }
      continue;
    }

    if (KANNADA_VOWELS[ch]) {
      result += KANNADA_VOWELS[ch];
      continue;
    }

    if (KANNADA_MATRAS[ch]) {
      result += KANNADA_MATRAS[ch];
      continue;
    }

    if (ch === 'ಂ') {
      result += 'm';
      continue;
    }

    if (ch === '್' || ch === 'ಃ') {
      continue;
    }

    result += ch;
  }

  return result;
}

export function phoneticStem(input: string): string {
  return transliterateToLatin(input)
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/sh/g, 's')
    .replace(/ks/g, 'ksh') // normalize lakshmi / laksmi
    .replace(/ksh/g, 'ks')
    .replace(/v/g, 'w')
    .replace(/a$/, '') // handle Kannada trailing 'a' vs Hindi schwa drop
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[a.length][b.length];
}

export function nameSimilarity(query: string, target: string): number {
  const qRaw = query.trim().toLowerCase();
  const tRaw = target.trim().toLowerCase();
  if (!qRaw || !tRaw) return 0;
  if (qRaw === tRaw) return 1;

  const qLatin = transliterateToLatin(qRaw);
  const tLatin = transliterateToLatin(tRaw);
  if (qLatin === tLatin) return 0.99;

  const qStem = phoneticStem(qRaw);
  const tStem = phoneticStem(tRaw);
  if (!qStem || !tStem) return 0;
  if (qStem === tStem) return 0.97;

  const maxLen = Math.max(qLatin.length, tLatin.length);
  const distLatin = levenshteinDistance(qLatin, tLatin);
  const latinScore = 1 - distLatin / maxLen;

  const maxStemLen = Math.max(qStem.length, tStem.length);
  const distStem = levenshteinDistance(qStem, tStem);
  const stemScore = 1 - distStem / maxStemLen;

  let prefixBonus = 0;
  if (tLatin.startsWith(qLatin) && qLatin.length >= 3) {
    prefixBonus = 0.14;
  } else if (qLatin.length >= 3 && tLatin.slice(0, 2) === qLatin.slice(0, 2)) {
    prefixBonus = 0.06;
  }

  return Math.min(0.95, Math.max(latinScore, stemScore) + prefixBonus);
}

export function customerMatchesSearch(customer: Customer, searchQuery: string): boolean {
  const q = searchQuery.trim();
  if (!q) return true;
  const candidates = [customer.name, ...customer.aliases, customer.phone ?? ''].filter(Boolean);
  const qLower = q.toLowerCase();
  const qStem = phoneticStem(q);

  for (const cand of candidates) {
    if (cand.toLowerCase().includes(qLower)) return true;
    const cLatin = transliterateToLatin(cand);
    const qLatin = transliterateToLatin(q);
    if (cLatin.includes(qLatin)) return true;
    const cStem = phoneticStem(cand);
    if (qStem && cStem.includes(qStem)) return true;
    if (q.length >= 3 && nameSimilarity(q, cand) >= 0.72) return true;
  }
  return false;
}

export interface CustomerResolution {
  kind: 'exact' | 'similar' | 'ambiguous' | 'none';
  customer?: Customer;
  candidates?: Customer[];
  score?: number;
}

export function resolveCustomerByName(
  query: string,
  customers: Customer[],
): CustomerResolution {
  const trimmed = query.trim();
  if (!trimmed || customers.length === 0) {
    return { kind: 'none' };
  }

  const scored = customers
    .map((customer) => {
      const names = [customer.name, ...customer.aliases];
      const best = Math.max(...names.map((n) => nameSimilarity(trimmed, n)));
      return { customer, score: best };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];

  if (!top || top.score < 0.56) {
    return { kind: 'none' };
  }

  // Exact match across scripts
  if (top.score >= 0.96) {
    if (second && second.score >= 0.96 && second.customer.id !== top.customer.id) {
      return { kind: 'ambiguous', candidates: [top.customer, second.customer] };
    }
    return { kind: 'exact', customer: top.customer, score: top.score };
  }

  // Two close matches (e.g. "Rake" -> Rakesh 0.80 & Ramesh 0.72)
  const candidatesConfusable =
    second &&
    nameSimilarity(top.customer.name, second.customer.name) >= 0.75 &&
    second.score >= 0.52;

  if (
    second &&
    top.score < 0.96 &&
    ((second.score >= 0.56 && top.score - second.score <= 0.18) || candidatesConfusable)
  ) {
    return {
      kind: 'ambiguous',
      candidates: [top.customer, second.customer],
      score: top.score,
    };
  }

  if (top.score >= 0.72) {
    return { kind: 'similar', customer: top.customer, score: top.score };
  }

  return { kind: 'none' };
}
