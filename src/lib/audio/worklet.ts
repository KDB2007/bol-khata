/**
 * AudioWorklet processor source. It computes a per-frame RMS for the level
 * meter and forwards raw mono float samples to the main thread for WAV encoding.
 */

export const WORKLET_PROCESSOR_NAME = 'bol-rms';

export const workletSource = `
class BolRmsProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameSize = 1024;
    this.buffer = new Float32Array(this.frameSize);
    this.filled = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    if (channel) {
      for (let i = 0; i < channel.length; i += 1) {
        this.buffer[this.filled] = channel[i];
        this.filled += 1;
        if (this.filled === this.frameSize) {
          let sum = 0;
          for (let j = 0; j < this.frameSize; j += 1) sum += this.buffer[j] * this.buffer[j];
          const rms = Math.sqrt(sum / this.frameSize);
          this.port.postMessage({ rms, samples: this.buffer.slice() });
          this.buffer = new Float32Array(this.frameSize);
          this.filled = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('bol-rms', BolRmsProcessor);
`;

export function createWorkletUrl(): string {
  const blob = new Blob([workletSource], { type: 'application/javascript' });
  return URL.createObjectURL(blob);
}
