import type { VoiceLocale } from '@/types/ledger';

export interface SpeakOptions {
  locale: VoiceLocale;
  rate: number;
  enabled: boolean;
  slowDown?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

export function isSpeechSynthesisAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function hasMatchingVoiceForLocale(locale: VoiceLocale): boolean {
  if (!isSpeechSynthesisAvailable()) return false;
  const voices = window.speechSynthesis.getVoices();
  // If browser hasn't loaded voices synchronously yet, assume available until checked
  if (voices.length === 0) return true;
  const targetPrefix = locale === 'kn' ? 'kn' : 'hi';
  return voices.some((v) => v.lang.toLowerCase().startsWith(targetPrefix));
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisAvailable()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakText(
  text: string,
  options: SpeakOptions,
): { voiceFound: boolean; cancel: () => void } {
  if (!options.enabled || !isSpeechSynthesisAvailable() || !text.trim()) {
    options.onEnd?.();
    return { voiceFound: true, cancel: () => {} };
  }

  stopSpeaking();

  const voices = window.speechSynthesis.getVoices();
  const langTag = options.locale === 'kn' ? 'kn-IN' : 'hi-IN';
  const langPrefix = options.locale === 'kn' ? 'kn' : 'hi';
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === langTag.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
    voices.find((v) => v.lang.toLowerCase().includes('in'));

  const voiceFound = voices.length === 0 || Boolean(
    voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)),
  );

  // If Kannada voice is missing completely and no Indian fallback exists, still invoke onEnd cleanly
  if (voices.length > 0 && !matchedVoice && options.locale === 'kn') {
    options.onEnd?.();
    return { voiceFound: false, cancel: () => {} };
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = langTag;
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }
  const effectiveRate = options.slowDown
    ? Math.max(0.65, options.rate * 0.82)
    : options.rate;
  utterance.rate = Math.min(1.5, Math.max(0.65, effectiveRate));

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    options.onEnd?.();
  };

  // Safety timeout in case speechSynthesis hangs in headless/iframe browsers
  const safetyTimer = window.setTimeout(finish, 9000);

  utterance.onstart = () => {
    options.onStart?.();
  };
  utterance.onend = () => {
    window.clearTimeout(safetyTimer);
    finish();
  };
  utterance.onerror = () => {
    window.clearTimeout(safetyTimer);
    finish();
  };

  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    window.clearTimeout(safetyTimer);
    finish();
  }

  return {
    voiceFound,
    cancel: () => {
      window.clearTimeout(safetyTimer);
      stopSpeaking();
      finish();
    },
  };
}
