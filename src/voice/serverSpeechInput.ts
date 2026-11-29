/**
 * Server-backed speech input (Ghost Pepper-style stack).
 * AudioWorklet capture -> 16 kHz mono WAV -> POST /api/stt -> sanitized transcript.
 * The local faster-whisper service and the optional OpenRouter service both sit
 * behind /api/stt; no audio is stored and the key never reaches the browser.
 */

import {
  COMMAND_CONFIG, CONFIRM_CONFIG, createDetector, pushFrame,
  type DetectorState,
} from '@/lib/audio/silence';
import { arrayBufferToBase64, downsampleTo16k, encodeWav } from '@/lib/audio/wav';
import { createWorkletUrl } from '@/lib/audio/worklet';
import { apiUrl } from '@/lib/api';
import { isLikelyHallucination, sanitizeTranscript } from '@/lib/hallucination';
import type { VoiceLocale } from '@/types/ledger';

export type SpeechMode = 'command' | 'confirm';
export type ServerSpeechError =
  | 'unsupported' | 'denied' | 'no-speech' | 'network'
  | 'provider' | 'stt_disabled' | 'hallucination' | 'aborted';

export interface ServerSpeechFinal {
  text: string;
  durationMs: number;
  peakRms: number;
  transcriptionMs: number;
}

type Callbacks = {
  onLevel: (rms: number) => void;
  onInterim: (text: string) => void;
  onFinal: (result: ServerSpeechFinal) => void;
  onError: (error: ServerSpeechError, message?: string) => void;
};

export interface ServerSpeechOptions {
  language: VoiceLocale | 'auto';
  mode: SpeechMode;
  vocabulary: string[];
  /** v1 click-to-toggle: true disables silence/no-speech auto-stop. */
  stopOnSilence?: boolean;
}

export class ServerSpeechInput {
  private stream?: MediaStream;
  private context?: AudioContext;
  private source?: MediaStreamAudioSourceNode;
  private node?: AudioWorkletNode;
  private sink?: GainNode;
  private workletUrl?: string;
  private samples: number[] = [];
  private detector?: DetectorState;
  private startedAt = 0;
  private finished = false;
  private generation = 0;
  private language: VoiceLocale | 'auto' = 'auto';
  private vocabulary: string[] = [];
  private mode: SpeechMode = 'command';
  private stopOnSilence = false;
  private detectorConfig = COMMAND_CONFIG;
  private cb: Callbacks;

  constructor(callbacks: Callbacks) {
    this.cb = callbacks;
  }

  async start(opts: ServerSpeechOptions): Promise<boolean> {
    const gen = ++this.generation;
    this.finished = false;
    this.samples = [];
    this.language = opts.language;
    this.vocabulary = opts.vocabulary;
    this.mode = opts.mode;
    this.stopOnSilence = opts.stopOnSilence ?? false;
    const baseConfig = this.mode === 'confirm' ? CONFIRM_CONFIG : COMMAND_CONFIG;
    this.detectorConfig = this.stopOnSilence
      ? {
          ...baseConfig,
          stopSilenceMs: Number.POSITIVE_INFINITY,
          noSpeechTimeoutMs: Number.POSITIVE_INFINITY,
          // Keep clips short: faster-whisper on CPU scales with audio length.
          maxDurationMs: 20000,
        }
      : baseConfig;

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      this.cb.onError('unsupported', 'A secure context (HTTPS or localhost) is required for microphone capture.');
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
      this.cb.onError('unsupported', 'AudioWorklet is not supported in this browser.');
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (gen !== this.generation || this.finished) {
        this.cleanup();
        return false;
      }
      this.context = new AudioContext();
      this.workletUrl = createWorkletUrl();
      await this.context.audioWorklet.addModule(this.workletUrl);
      if (gen !== this.generation || this.finished) {
        this.cleanup();
        return false;
      }
      this.source = this.context.createMediaStreamSource(this.stream);
      this.node = new AudioWorkletNode(this.context, 'bol-rms');
      this.sink = this.context.createGain();
      this.sink.gain.value = 0;

      this.node.port.onmessage = (event: MessageEvent) => {
        const { rms, samples } = event.data as { rms: number; samples: Float32Array };
        this.onFrame(rms, samples);
      };
      this.source.connect(this.node);
      this.node.connect(this.sink);
      this.sink.connect(this.context.destination);
      // Start the clock only once the microphone is actually live. Permission
      // prompts used to consume the detector's budget before speech began.
      this.startedAt = Date.now();
      this.detector = createDetector(this.detectorConfig, this.startedAt);
      return true;
    } catch (error) {
      this.cb.onError(
        (error as { name?: string })?.name === 'NotAllowedError' ? 'denied' : 'unsupported',
        error instanceof Error ? error.message : undefined,
      );
      this.cleanup();
      return false;
    }
  }

  private onFrame(rms: number, samples: Float32Array): void {
    if (this.finished || !this.detector) return;
    this.cb.onLevel(rms);
    for (const sample of samples) this.samples.push(sample);

    const { state, action } = pushFrame(this.detector, rms, Date.now(), this.detectorConfig);
    this.detector = state;
    if (action.type === 'no-speech') {
      this.finished = true;
      this.cleanup();
      this.cb.onError('no-speech');
    } else if (action.type === 'stop') {
      void this.finalize();
    }
  }

  /** Second mic tap submits; abort() discards. */
  async finalize(): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    const gen = this.generation;
    const durationMs = Date.now() - this.startedAt;
    const peakRms = this.detector?.peakRms ?? 0;
    const sampleRate = this.context?.sampleRate ?? 16000;
    const pcm = downsampleTo16k(new Float32Array(this.samples), sampleRate);
    this.cleanup();

    if (pcm.length === 0) {
      this.cb.onError('no-speech');
      return;
    }

    const wav = encodeWav(pcm);
    const started = Date.now();
    try {
      const response = await fetch(apiUrl('/api/stt'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: arrayBufferToBase64(wav),
          format: 'wav',
          language: this.language,
          vocabulary: this.vocabulary.slice(0, 50),
          mode: this.mode,
        }),
        // Local Whisper on CPU can be slow; the client timeout must stay above
        // the server timeout so a valid result is never discarded mid-flight.
        signal: AbortSignal.timeout(60000),
      });
      if (gen !== this.generation) return; // superseded by a new recording

      let json: any;
      try {
        json = await response.json();
      } catch {
        this.cb.onError('network', `HTTP ${response.status} — non-JSON response (API proxy missing?)`);
        return;
      }
      if (!response.ok) {
        this.cb.onError('network', `HTTP ${response.status} ${String(json?.error ?? '')}`.trim());
        return;
      }
      if (json?.error) {
        const code = String(json.error);
        if (code === 'stt_disabled') this.cb.onError('stt_disabled');
        else if (code === 'timeout') this.cb.onError('network', 'transcription timed out on the server');
        else this.cb.onError('provider', code);
        return;
      }
      const raw = String(json.text ?? '');
      const text = sanitizeTranscript(raw);
      if (!text || isLikelyHallucination(raw, { durationMs, peakRms })) {
        this.cb.onError('hallucination');
        return;
      }
      this.cb.onFinal({ text, durationMs, peakRms, transcriptionMs: Date.now() - started });
    } catch (error) {
      if (gen !== this.generation) return;
      const name = error instanceof Error ? error.name : '';
      this.cb.onError('network', name === 'TimeoutError' || name === 'AbortError' ? 'transcription timed out' : undefined);
    }
  }

  stop(): void {
    void this.finalize();
  }

  abort(): void {
    if (this.finished) return;
    this.finished = true;
    this.generation += 1;
    this.cleanup();
    // Never leave the caller hanging: an aborted capture must produce a
    // terminal event so UI state can be reset deterministically.
    this.cb.onError('aborted');
  }

  private cleanup(): void {
    try { this.node?.port.close(); } catch { /* ignore */ }
    try { this.source?.disconnect(); } catch { /* ignore */ }
    try { this.node?.disconnect(); } catch { /* ignore */ }
    try { this.sink?.disconnect(); } catch { /* ignore */ }
    try { void this.context?.close(); } catch { /* ignore */ }
    try { this.stream?.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
    if (this.workletUrl) {
      try { URL.revokeObjectURL(this.workletUrl); } catch { /* ignore */ }
    }
    this.node = undefined;
    this.source = undefined;
    this.sink = undefined;
    this.context = undefined;
    this.stream = undefined;
    this.workletUrl = undefined;
  }
}
