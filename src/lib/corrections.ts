/**
 * Deterministic learning from spoken customer-name corrections. Ported from v1's
 * src/core/corrections.ts ("Ghost Pepper" CorrectionStore idea), deliberately
 * narrower: only customer-name spellings are learned. Amounts, quantities and
 * item words are never rewritten — the ledger stays exact.
 */

import type { Customer, LearnedCorrection } from '@/types/ledger';
import { resolveCustomerByName } from './transliterate';

export type { LearnedCorrection } from '@/types/ledger';

export const EMPTY_LEARNED: LearnedCorrection[] = [];
export const MAX_LEARNED = 20;

const NAME_CORRECTION_RE = /^(.+?)\s+(?:nahi|नहीं|ಇಲ್ಲ)\s*,?\s+(.+)$/i;

function normalize(text: string): string {
  // ASR often appends punctuation; it must not block a name correction.
  return text.toLowerCase().replace(/[.,!?;:]+$/, '').replace(/\s+/g, ' ').trim();
}

function isName(text: string): boolean {
  return text.length <= 40 && /\p{L}/u.test(text) && !/\d/.test(text);
}

/**
 * Learn `wrong -> right` only when the corrected name resolves exactly to a known
 * customer and the misheard spelling is not already a real customer/alias.
 * Returns the same array by reference when nothing was learned.
 *
 * v2's rule parser reports a name swap as `customerQuery` (misheard) +
 * `secondCustomerQuery` (corrected), so both are accepted here.
 */
export function learnFromCustomerCorrection(
  transcript: string,
  customerQuery: string | undefined,
  secondCustomerQuery: string | undefined,
  customers: Customer[],
  existing: LearnedCorrection[] = EMPTY_LEARNED,
  now = Date.now(),
): LearnedCorrection[] {
  if (!secondCustomerQuery) return existing;
  const rightRaw = secondCustomerQuery.trim();
  if (!isName(rightRaw)) return existing;

  const match = resolveCustomerByName(rightRaw, customers);
  if (match.kind !== 'exact' || !match.customer) return existing;
  const right = match.customer.name;

  const spoken = (transcript ?? '').trim();
  const utterance = spoken.match(NAME_CORRECTION_RE);
  if (!utterance) return existing;
  const wrongRaw = (customerQuery ?? utterance[1]).trim();

  // The corrected value must agree with the utterance, otherwise the model
  // guessed and we must not teach it.
  if (normalize(utterance[2]) !== normalize(rightRaw)) return existing;
  if (!isName(wrongRaw)) return existing;
  if (resolveCustomerByName(wrongRaw, customers).kind !== 'none') return existing;

  const wrong = normalize(wrongRaw);
  if (!wrong || wrong === normalize(right)) return existing;

  const next = existing.filter((entry) => normalize(entry.wrong) !== wrong);
  next.push({ wrong, right, createdAt: now });
  return next.slice(-MAX_LEARNED);
}

/** Attach learned mishearings as aliases so the offline matcher also resolves them. */
export function customersWithLearnedAliases(
  customers: Customer[],
  learned: LearnedCorrection[],
): Customer[] {
  if (learned.length === 0) return customers;
  let changed = false;
  const next = customers.map((customer) => {
    const additions = learned
      .filter((entry) => entry.right === customer.name)
      .map((entry) => entry.wrong);
    if (additions.length === 0) return customer;
    const aliases = Array.from(new Set([...customer.aliases, ...additions]));
    if (aliases.length === customer.aliases.length) return customer;
    changed = true;
    return { ...customer, aliases };
  });
  return changed ? next : customers;
}

/** Corrected names first, so they fit in the STT prompt's 8-name budget. */
export function learnedVocabulary(learned: LearnedCorrection[]): string[] {
  return Array.from(new Set(learned.map((entry) => entry.right)));
}
