/** Minimal OpenRouter chat-completions client for JSON-mode intent extraction. */

import { chatJsonAt } from './client';

export { LLMError } from './types';
export type { FetchLike, LLMConfig } from './types';

const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

export async function chatJson(system: string, user: string, cfg: import('./types').LLMConfig): Promise<unknown> {
  const headers: Record<string, string> = { Authorization: `Bearer ${cfg.apiKey ?? ''}` };
  if (cfg.referer) headers['HTTP-Referer'] = cfg.referer;
  if (cfg.title) headers['X-Title'] = cfg.title;
  return chatJsonAt(CHAT_URL, system, user, cfg, headers);
}
