/** OpenRouter audio transcription client. */

import { buildSttPrompt } from './prompt';
import type { SttRequest } from './index';

const TRANSCRIPTIONS_URL = 'https://openrouter.ai/api/v1/audio/transcriptions';

export type OpenRouterSttConfig = {
  apiKey: string;
  model: string;
  timeoutMs: number;
  referer?: string;
  title?: string;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
};

export class SttError extends Error {
  constructor(message: string, public readonly kind: 'network' | 'timeout' | 'provider' | 'invalid' = 'provider') {
    super(message);
    this.name = 'SttError';
  }
}

function wantsRetry(status: number, body: string): boolean {
  return status >= 400 && /prompt|language/i.test(body);
}

async function call(request: SttRequest, config: OpenRouterSttConfig, includeHints: boolean): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };
  if (config.referer) headers['HTTP-Referer'] = config.referer;
  if (config.title) headers['X-Title'] = config.title;

  const body: Record<string, unknown> = {
    model: config.model,
    input_audio: { data: request.audioBase64, format: request.format },
  };
  if (includeHints) {
    body.language = request.language;
    body.prompt = buildSttPrompt(request.vocabulary, request.language, request.mode);
  }

  try {
    const fetchImpl = config.fetchImpl ?? (globalThis.fetch as typeof fetch);
    return await fetchImpl(TRANSCRIPTIONS_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (error) {
    const aborted = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new SttError(aborted ? 'STT request timed out' : 'STT network error', aborted ? 'timeout' : 'network');
  }
}

export async function transcribeWithOpenRouter(
  request: SttRequest,
  config: OpenRouterSttConfig,
): Promise<{ text: string }> {
  let response = await call(request, config, true);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    if (wantsRetry(response.status, body)) {
      response = await call(request, config, false);
    } else {
      throw new SttError(`STT provider returned ${response.status}`, 'provider');
    }
  }
  if (!response.ok) throw new SttError(`STT provider returned ${response.status}`, 'provider');

  let payload: any;
  try {
    payload = await response.json();
  } catch {
    throw new SttError('STT returned invalid JSON', 'invalid');
  }
  if (typeof payload?.text !== 'string') {
    throw new SttError('STT returned no text', 'invalid');
  }
  return { text: payload.text };
}
