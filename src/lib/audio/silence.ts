/**
 * Pure voice-activity / silence detector. Frames are RMS values with a
 * timestamp in milliseconds; the caller decides how often to feed it.
 */

export type SilenceConfig = {
  startThreshold: number;
  stopSilenceMs: number;
  maxDurationMs: number;
  noSpeechTimeoutMs: number;
  calibrationMs: number;
};

export const COMMAND_CONFIG: SilenceConfig = {
  startThreshold: 0.004,
  stopSilenceMs: 1500,
  maxDurationMs: 15000,
  noSpeechTimeoutMs: 6000,
  calibrationMs: 300,
};

export const CONFIRM_CONFIG: SilenceConfig = {
  startThreshold: 0.004,
  stopSilenceMs: 1000,
  maxDurationMs: 5000,
  noSpeechTimeoutMs: 6000,
  calibrationMs: 300,
};

export type DetectorPhase = 'calibrating' | 'waiting' | 'speech' | 'stopped';

export type FrameAction = DetectorAction;

export type DetectorState = {
  phase: DetectorPhase;
  startedAt: number;
  speechStartedAt: number;
  lastSpeechAt: number;
  peakRms: number;
  ambientSum: number;
  ambientFrames: number;
  threshold: number;
  reason?: 'silence' | 'hard-cap' | 'no-speech';
};

export type DetectorAction = {
  type: 'none' | 'speech-start' | 'stop' | 'no-speech';
  reason?: DetectorState['reason'];
};

export function createDetector(config: SilenceConfig, now: number): DetectorState {
  return {
    phase: 'calibrating',
    startedAt: now,
    speechStartedAt: now,
    lastSpeechAt: now,
    peakRms: 0,
    ambientSum: 0,
    ambientFrames: 0,
    threshold: config.startThreshold,
  };
}

/** Feed one RMS frame. Returns the updated state and any action to take. */
export function pushFrame(
  state: DetectorState,
  rms: number,
  now: number,
  config: SilenceConfig = COMMAND_CONFIG,
): { state: DetectorState; action: DetectorAction } {
  if (state.phase === 'stopped') return { state, action: { type: 'none' } };

  if (state.phase === 'calibrating') {
    const next: DetectorState = {
      ...state,
      ambientSum: state.ambientSum + rms,
      ambientFrames: state.ambientFrames + 1,
      peakRms: Math.max(state.peakRms, rms),
    };
    if (now - state.startedAt < config.calibrationMs) return { state: next, action: { type: 'none' } };
    const ambient = next.ambientFrames ? next.ambientSum / next.ambientFrames : 0;
    return {
      state: { ...next, phase: 'waiting', threshold: Math.max(config.startThreshold, ambient * 2) },
      action: { type: 'none' },
    };
  }

  if (state.phase === 'waiting') {
    if (rms > state.threshold) {
      return {
        state: {
          ...state, phase: 'speech', speechStartedAt: now, lastSpeechAt: now,
          peakRms: Math.max(state.peakRms, rms),
        },
        action: { type: 'speech-start' },
      };
    }
    if (now - state.startedAt >= config.noSpeechTimeoutMs) {
      return { state: { ...state, phase: 'stopped', reason: 'no-speech' }, action: { type: 'no-speech' } };
    }
    return { state: { ...state, peakRms: Math.max(state.peakRms, rms) }, action: { type: 'none' } };
  }

  const peakRms = Math.max(state.peakRms, rms);
  const next = { ...state, peakRms };
  if (now - state.speechStartedAt >= config.maxDurationMs) {
    return { state: { ...next, phase: 'stopped', reason: 'hard-cap' }, action: { type: 'stop', reason: 'hard-cap' } };
  }
  if (rms > state.threshold) {
    return { state: { ...next, lastSpeechAt: now }, action: { type: 'none' } };
  }
  if (now - state.lastSpeechAt >= config.stopSilenceMs) {
    return { state: { ...next, phase: 'stopped', reason: 'silence' }, action: { type: 'stop', reason: 'silence' } };
  }
  return { state: next, action: { type: 'none' } };
}
