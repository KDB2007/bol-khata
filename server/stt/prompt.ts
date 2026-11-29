/** Vocabulary hints for speech-to-text, capped at 200 characters. */

const HI_WORDS = 'udhaar, baaki, rupaye, kilo, atta, chawal, tel, haan, nahi, sahi';
const KN_WORDS = 'udhaara, baaki, rupaye, houdu, illa, sari';
const AUTO_WORDS = 'udhaar, baaki, rupaye, kilo, haan, nahi, sahi, houdu, illa, sari';
const HI_CONFIRM = 'haan, haa, nahi, sahi, theek';
const KN_CONFIRM = 'houdu, sari, illa';
const AUTO_CONFIRM = 'haan, nahi, sahi, houdu, illa, sari';

// Ghost Pepper appends a language-preservation instruction to its prompts.
// Whisper frequently translates Hinglish/Kannada into English; this tells it
// to keep the original language and script. The auto hint covers both.
const LANGUAGE_HINT = 'Preserve original language; do not translate to English.';
const BILINGUAL_HINT = 'Preserve Hindi/Kannada/Hinglish; do not translate.';
const MAX_PROMPT_CHARS = 200;

export type SttLanguage = 'hi' | 'kn' | 'auto';

export function buildSttPrompt(
  vocabulary: string[],
  language: SttLanguage,
  mode: 'command' | 'confirm',
): string {
  const base = mode === 'confirm'
    ? (language === 'hi' ? HI_CONFIRM : language === 'kn' ? KN_CONFIRM : AUTO_CONFIRM)
    : (language === 'hi' ? HI_WORDS : language === 'kn' ? KN_WORDS : AUTO_WORDS);
  const hint = language === 'auto' ? BILINGUAL_HINT : LANGUAGE_HINT;
  const suffix = `. ${hint}`;
  const budget = MAX_PROMPT_CHARS - base.length - suffix.length;

  // Fit as many customer names as the 200-character budget allows, rather than
  // truncating the hint (which is what a plain .slice() would do).
  let names = '';
  for (const name of vocabulary.slice(0, 8)) {
    if (!name) continue;
    const candidate = names ? `${names}, ${name}` : name;
    if (candidate.length > budget) break;
    names = candidate;
  }

  return `${base}${names ? `, ${names}` : ''}${suffix}`.slice(0, MAX_PROMPT_CHARS);
}
