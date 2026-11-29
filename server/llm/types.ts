/** Shared chat-completions types and parsing for cloud and local LLM providers. */

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type LLMConfig = {
  model: string;
  timeoutMs: number;
  apiKey?: string;
  referer?: string;
  title?: string;
  fetchImpl?: FetchLike;
  /** Local OpenAI-compatible endpoint; ignored by the cloud provider. */
  url?: string;
};

export class LLMError extends Error {
  constructor(message: string, public readonly kind: 'network' | 'timeout' | 'provider' | 'invalid' = 'provider') {
    super(message);
    this.name = 'LLMError';
  }
}

export function stripFences(content: string): string {
  return content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

export function wantsRetryWithoutFormat(status: number, body: string): boolean {
  return status >= 400 && /response_format|json_object|json mode|unsupported parameter/i.test(body);
}

/** Parse an OpenAI-compatible chat-completions envelope into a JSON object. */
export async function parseChatContent(response: Response): Promise<unknown> {
  let payload: any;
  try {
    payload = await response.json();
  } catch {
    throw new LLMError('LLM returned invalid JSON envelope', 'invalid');
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new LLMError('LLM returned no message content', 'invalid');
  }

  try {
    const parsed = JSON.parse(stripFences(content));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new LLMError('LLM returned invalid JSON content', 'invalid');
  }
}
