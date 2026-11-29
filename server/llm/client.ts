/** Shared chat-completions request flow. Used by both OpenRouter and local servers. */

import {
  LLMError, parseChatContent, wantsRetryWithoutFormat, type FetchLike, type LLMConfig,
} from './types';

export async function chatJsonAt(
  url: string,
  system: string,
  user: string,
  cfg: LLMConfig,
  headers: Record<string, string>,
): Promise<unknown> {
  const call = async (includeResponseFormat: boolean): Promise<Response> => {
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0,
    };
    if (includeResponseFormat) body.response_format = { type: 'json_object' };

    const fetchImpl = cfg.fetchImpl ?? (globalThis.fetch as FetchLike);
    try {
      return await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (error) {
      const aborted = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new LLMError(aborted ? 'LLM request timed out' : 'LLM network error', aborted ? 'timeout' : 'network');
    }
  };

  let response = await call(true);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    if (wantsRetryWithoutFormat(response.status, body)) response = await call(false);
    else throw new LLMError(`LLM provider returned ${response.status}`, 'provider');
  }
  return parseChatContent(response);
}
