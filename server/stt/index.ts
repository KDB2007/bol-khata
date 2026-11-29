/** Provider selection and vocabulary-hint shaping for speech-to-text. */

import { transcribeWithOpenRouter, type OpenRouterSttConfig } from './openrouter';
import { transcribeWithLocalWhisper } from './localWhisper';

export type SttRequest = {
  audioBase64: string;
  format: 'wav';
  language: 'hi' | 'kn' | 'auto';
  vocabulary: string[];
  mode: 'command' | 'confirm';
};

export type SttConfig = OpenRouterSttConfig & {
  provider: 'openrouter' | 'local' | 'disabled';
  localUrl: string;
};

export { buildSttPrompt } from './prompt';

export async function transcribe(request: SttRequest, config: SttConfig): Promise<{ text: string }> {
  if (config.provider === 'local') {
    return transcribeWithLocalWhisper(request, config);
  }
  return transcribeWithOpenRouter(request, config);
}
