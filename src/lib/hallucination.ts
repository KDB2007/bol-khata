/**
 * Whisper-class models sometimes invent text during silence or noise. A
 * rejected transcript is treated as "no speech" by the conversation layer.
 */

export type AudioMeta = { durationMs: number; peakRms: number };

export const SPEECH_RMS_THRESHOLD = 0.004;
// Short confirmations ("haan", "nahi") can be under 350 ms; keep the gate lenient
// enough that a quick spoken reply is never mistaken for a hallucination.
const MIN_SPEECH_MS = 120;
const LONG_CLIP_MS = 1200;

const FILLER_PHRASES = [
  'thank you', 'thanks for watching', 'thanks for watching!', 'thank you for watching',
  'thanks', 'thankyou', 'you', 'subscribe', 'like and subscribe', 'please subscribe',
  'the end', 'bye', 'goodbye', 'subtitles by', 'captions by', 'closed captions',
  'music', 'applause', 'laughter', 'logo', 'www', 'dot com',
  'धन्यवाद', 'अलविदा', 'समाप्त', 'ಧನ್ಯವಾದ', 'ಅಲ್ಲಿಗೆ',
];

// Artefact tokens emitted by Whisper-class models on silence/noise. Ported from
// Ghost Pepper's SpeechTranscriber.removeArtifacts(from:).
const ARTIFACT_PATTERNS: RegExp[] = [
  /\[\s*BLANK_AUDIO\s*\]/gi,
  /\[\s*NO_SPEECH\s*\]/gi,
  /\(\s*blank audio\s*\)/gi,
  /\(\s*no speech\s*\)/gi,
  /\[\s*MUSIC\s*\]/gi,
  /\[\s*APPLAUSE\s*\]/gi,
  /\[\s*LAUGHTER\s*\]/gi,
];

/**
 * Strip ASR artefact tags and unfinished model "thinking" blocks before the
 * transcript reaches the parser. Both patterns come from Ghost Pepper's
 * TextCleaner.sanitizeCleanupOutput(); kept deterministic so no model can
 * rewrite an amount or a customer name.
 */
export function sanitizeTranscript(text: string): string {
  let clean = (text ?? '').trim();
  for (const pattern of ARTIFACT_PATTERNS) clean = clean.replace(pattern, '');
  clean = clean.replace(/<think\b[^>]*>[\s\S]*?<\/think\s*>/gi, '');
  clean = clean.replace(/^\s*<think\b[^>]*>[\s\S]*$/i, '');
  return clean.replace(/\s+/g, ' ').trim();
}

function hasLongRepetition(text: string): boolean {
  const words = text.toLowerCase().trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i + 4 < words.length; i += 1) {
    if (words.slice(i, i + 5).every((word) => word === words[i])) return true;
  }
  return /(.)\1{4,}/iu.test(text);
}

export function isLikelyHallucination(text: string, meta: AudioMeta): boolean {
  const clean = sanitizeTranscript(text);
  if (!clean) return true;
  if (meta.durationMs < MIN_SPEECH_MS) return true;
  if (meta.peakRms < SPEECH_RMS_THRESHOLD) return true;

  const lower = clean.toLowerCase().replace(/[.!?]+$/, '').trim();
  if ((meta.durationMs < LONG_CLIP_MS || meta.peakRms < SPEECH_RMS_THRESHOLD * 2)
    && FILLER_PHRASES.some((phrase) => lower === phrase
      || lower.startsWith(`${phrase} `) || lower.endsWith(` ${phrase}`))) {
    return true;
  }

  return hasLongRepetition(clean);
}
