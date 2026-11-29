/** Optional local faster-whisper FastAPI server client. */

import { buildSttPrompt } from './prompt';
import type { SttRequest } from './index';

export type LocalSttConfig = {
  localUrl: string;
  timeoutMs: number;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
};

export async function transcribeWithLocalWhisper(
  request: SttRequest,
  config: LocalSttConfig,
): Promise<{ text: string }> {
  const form = new FormData();
  const bytes = Buffer.from(request.audioBase64, 'base64');
  form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'audio.wav');
  form.append('language', request.language);
  form.append('prompt', buildSttPrompt(request.vocabulary, request.language, request.mode));

  let response: Response;
  try {
    const fetchImpl = config.fetchImpl ?? (globalThis.fetch as typeof fetch);
    response = await fetchImpl(config.localUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const kind = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'provider';
    throw Object.assign(new Error('Local STT unavailable'), { kind });
  }

  if (!response.ok) throw Object.assign(new Error(`Local STT returned ${response.status}`), { kind: 'provider' });
  try {
    const payload = await response.json();
    if (typeof payload?.text !== 'string') throw new Error('no text');
    return { text: payload.text };
  } catch {
    throw Object.assign(new Error('Local STT returned invalid JSON'), { kind: 'invalid' });
  }
}
