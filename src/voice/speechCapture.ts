/**
 * Speech capture — server-side Whisper only (the Ghost Pepper-style stack).
 * Microphone audio is captured with an AudioWorklet, encoded as 16 kHz mono
 * WAV and sent to /api/stt. There is deliberately no Web Speech API path.
 */

import { apiUrl } from '@/lib/api';
import type { SpeechEngine, VoiceLocale } from '@/types/ledger';
import { ServerSpeechInput } from './serverSpeechInput';

export type { SpeechEngine } from '@/types/ledger';
export type CaptureMode = 'command' | 'confirm';

export interface CaptureMeta {
  durationMs: number;
  peakRms: number;
  latencyMs?: number;
  engine?: string;
}

export interface CaptureCallbacks {
  onStart?: () => void;
  onInterim?: (text: string) => void;
  onFinal: (text: string, meta?: CaptureMeta) => void;
  onError: (code: 'not-supported' | 'not-allowed' | 'no-speech' | 'aborted' | 'other', message?: string) => void;
  onEnd?: () => void;
  onLevel?: (rms: number) => void;
  onEngine?: (label: string) => void;
}

export interface ActiveCaptureSession {
  stop: () => void;
  abort: () => void;
}

export interface CaptureOptions {
  /** Kept for callers; server capture is click-to-toggle and ignores silence timeouts. */
  silenceMs?: number;
  maxWaitMs?: number;
  engine?: SpeechEngine;
  vocabulary?: string[];
  mode?: CaptureMode;
}

type SttHealth = { llm?: string; stt?: string };

const HEALTH_TTL_MS = 10_000;
let healthCache: SttHealth | undefined;
let healthCheckedAt = 0;
let engineLabel = 'Server (local)';

/** Probe /api/health quietly. Never logs transcripts, audio or keys. */
export async function warmSpeechEngine(): Promise<void> {
  const now = Date.now();
  // A cached "disabled" result goes stale quickly: the Python service may have
  // been started after the page loaded.
  const ttl = healthCache?.stt === 'disabled' ? 1000 : HEALTH_TTL_MS;
  if (now - healthCheckedAt < ttl) return;
  healthCheckedAt = now;
  try {
    const response = await fetch(apiUrl('/api/health'), { signal: AbortSignal.timeout(800) });
    healthCache = (await response.json()) as SttHealth;
  } catch {
    healthCache = { stt: 'disabled' };
  }
}

/** Force a fresh probe (used by Settings after starting the local service). */
export async function refreshSpeechEngine(): Promise<void> {
  healthCheckedAt = 0;
  await warmSpeechEngine();
  return undefined;
}

/**
 * The mic is always offered: /api/stt is the single source of truth for model
 * availability. A stale or failed /api/health probe must never stop recording
 * before the user has even spoken. Errors are reported after submission.
 */
export function canCaptureSpeech(): boolean {
  return true;
}

export function getEngineLabel(): string {
  return engineLabel;
}

/** @deprecated Web Speech was removed. Kept as an alias for older call sites. */
export function isSpeechRecognitionSupported(): boolean {
  return canCaptureSpeech();
}

export function buildVocabulary(customers: { name: string }[], learnedRights: string[] = []): string[] {
  const staticWords = ['udhaar', 'baaki', 'rupaye', 'kilo', 'packet', 'haan', 'nahi', 'sahi', 'houdu', 'illa', 'sari'];
  return Array.from(new Set([
    ...learnedRights,
    ...customers.map((c) => c.name),
    ...staticWords,
  ])).slice(0, 50);
}

function serverEngineLabel(): string {
  if (healthCache?.stt === 'openrouter') return 'Server (OpenRouter)';
  return 'Server (local)';
}

export function startSpeechCapture(
  locale: VoiceLocale,
  callbacks: CaptureCallbacks,
  options?: CaptureOptions,
): ActiveCaptureSession | null {
  void warmSpeechEngine();

  engineLabel = serverEngineLabel();
  callbacks.onEngine?.(engineLabel);
  callbacks.onStart?.();

  const server = new ServerSpeechInput({
    onLevel: (rms) => callbacks.onLevel?.(rms),
    onInterim: (text) => callbacks.onInterim?.(text),
    onFinal: (result) => {
      callbacks.onFinal(result.text, {
        durationMs: result.durationMs,
        peakRms: result.peakRms,
        latencyMs: result.transcriptionMs,
        engine: engineLabel,
      });
      callbacks.onEnd?.();
    },
    onError: (error, message) => {
      if (error === 'aborted') callbacks.onError('aborted');
      else if (error === 'no-speech') callbacks.onError('no-speech', message);
      else if (error === 'denied') callbacks.onError('not-allowed', message);
      else if (error === 'unsupported' || error === 'stt_disabled') {
        callbacks.onError('not-supported', message);
      } else if (error === 'hallucination') {
        callbacks.onError('no-speech', message ?? 'The model did not hear clear speech.');
      } else {
        callbacks.onError('other', message);
      }
      callbacks.onEnd?.();
    },
  });

  void server.start({
    // Auto-detect Hindi, Kannada or Hinglish from the audio itself.
    language: 'auto',
    mode: options?.mode ?? 'command',
    vocabulary: options?.vocabulary ?? [],
    stopOnSilence: false, // click-to-toggle: the second tap submits
  }).then((ok) => {
    if (!ok) server.abort();
  });

  return { stop: () => server.stop(), abort: () => server.abort() };
}
