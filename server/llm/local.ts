/**
 * Local OpenAI-compatible chat-completions client. Talks to the llama.cpp / GGUF
 * server in server/local-llm/ — the same class of on-device Qwen model Ghost
 * Pepper uses for cleanup, here used for intent extraction. No API key needed.
 */

import { chatJsonAt } from './client';
import type { LLMConfig } from './types';

export const DEFAULT_LOCAL_LLM_URL = 'http://localhost:8002/v1/chat/completions';

export async function chatJson(system: string, user: string, cfg: LLMConfig): Promise<unknown> {
  return chatJsonAt(cfg.url || DEFAULT_LOCAL_LLM_URL, system, user, cfg, {});
}
