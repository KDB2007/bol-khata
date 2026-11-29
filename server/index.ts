import 'dotenv/config';
import express, { type Express } from 'express';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import { z } from 'zod';

import { extractionSchema } from './extraction';
import { buildUserMessage, SYSTEM_PROMPT } from './llm/extractPrompt';
import { chatJson as chatJsonLocal, DEFAULT_LOCAL_LLM_URL } from './llm/local';
import { chatJson as chatJsonOpenRouter, LLMError, type FetchLike } from './llm/openrouter';
import { transcribe } from './stt';

export type AppConfig = {
  llm: {
    enabled: boolean;
    provider: 'openrouter' | 'local';
    apiKey: string;
    model: string;
    url?: string;
    timeoutMs: number;
    referer?: string;
    title?: string;
    fetchImpl?: FetchLike;
  };
  sttProvider: 'openrouter' | 'local' | 'disabled';
  sttApiKey?: string;
  sttModel?: string;
  sttTimeoutMs?: number;
  sttFetchImpl?: FetchLike;
  localSttUrl?: string;
};

function envConfig(): AppConfig {
  const apiKey = process.env.OPENROUTER_API_KEY ?? '';
  const model = process.env.LLM_MODEL ?? '';
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS ?? '5000');
  const llmProvider = process.env.LLM_PROVIDER === 'openrouter' ? 'openrouter' : 'local';
  const localLlmUrl = process.env.LOCAL_LLM_URL ?? DEFAULT_LOCAL_LLM_URL;
  const llmModel = llmProvider === 'local'
    ? (process.env.LOCAL_LLM_MODEL ?? 'Qwen3.5-0.8B-Q4_K_M.gguf')
    : model;
  const provider = process.env.STT_PROVIDER ?? 'local';
  const sttTimeoutMs = Number(process.env.STT_TIMEOUT_MS ?? (provider === 'local' ? '30000' : '8000'));
  return {
    llm: {
      provider: llmProvider,
      enabled: llmProvider === 'local' ? Boolean(localLlmUrl) : Boolean(apiKey && model),
      apiKey,
      model: llmModel,
      url: localLlmUrl,
      timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 5000,
      referer: process.env.APP_REFERER,
      title: process.env.APP_TITLE,
    },
    sttProvider: provider === 'local' ? 'local' : (provider === 'openrouter' && apiKey ? 'openrouter' : 'disabled'),
    sttApiKey: apiKey,
    sttModel: process.env.STT_MODEL ?? 'openai/whisper-large-v3',
    sttTimeoutMs: Number.isFinite(sttTimeoutMs) ? sttTimeoutMs : 8000,
    localSttUrl: process.env.LOCAL_STT_URL ?? 'http://localhost:8001/transcribe',
  };
}

const extractBodySchema = z.strictObject({
  transcript: z.string().min(1).max(2000),
  language: z.enum(['hi', 'kn']),
  context: z.strictObject({
    knownCustomers: z.array(z.string().max(80)).max(50).optional(),
    hasPending: z.boolean().optional(),
    lastConfirmed: z.string().max(300).optional(),
  }).default({}),
});

/** Simple per-IP fixed-window limiter: 60 API requests per minute. */
function rateLimiter() {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > 60) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    next();
  };
}

export function createApp(overrides: Partial<AppConfig> = {}): Express {
  const config: AppConfig = {
    ...envConfig(),
    ...overrides,
    llm: { ...envConfig().llm, ...(overrides.llm ?? {}) },
  };
  const app = express();
  app.disable('x-powered-by');

  // The Figma Make / Vite preview can be served from a different origin than
  // this API. Allow it explicitly (no credentials, no cookies).
  const allowedOrigin = process.env.API_ALLOWED_ORIGIN ?? '*';
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use('/api', rateLimiter());

  app.get('/api/health', async (_req, res) => {
    let stt: string = config.sttProvider;
    // A configured local provider is only usable while its Python service is
    // reachable. Probing with a short timeout keeps the browser's engine choice
    // honest (browser fallback instead of a dead first recording).
    if (config.sttProvider === 'local') {
      try {
        await fetch(config.localSttUrl ?? 'http://localhost:8001/transcribe', {
          method: 'GET',
          signal: AbortSignal.timeout(700),
        });
      } catch {
        stt = 'disabled';
      }
    }
    res.json({ llm: config.llm.enabled ? 'ok' : 'disabled', stt });
  });

  app.post('/api/extract', express.json({ limit: '2kb' }), async (req, res) => {
    const parsed = extractBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.json({ error: 'invalid_request' });
      return;
    }
    if (!config.llm.enabled) {
      res.json({ error: 'llm_disabled' });
      return;
    }

    try {
      const chat = config.llm.provider === 'local' ? chatJsonLocal : chatJsonOpenRouter;
      const result = await chat(
        SYSTEM_PROMPT,
        buildUserMessage(parsed.data.transcript, parsed.data.context),
        {
          apiKey: config.llm.apiKey,
          model: config.llm.model,
          timeoutMs: config.llm.timeoutMs,
          referer: config.llm.referer,
          title: config.llm.title,
          fetchImpl: config.llm.fetchImpl,
          url: config.llm.url,
        },
      );
      const validated = extractionSchema.safeParse(result);
      if (!validated.success) {
        res.json({ error: 'invalid_extraction' });
        return;
      }
      res.json(validated.data);
    } catch (error) {
      const kind = error instanceof LLMError ? error.kind : 'provider';
      res.json({ error: kind });
    }
  });

  const sttBodySchema = z.strictObject({
    audioBase64: z.string().min(1),
    format: z.literal('wav'),
    language: z.enum(['hi', 'kn', 'auto']),
    vocabulary: z.array(z.string().max(80)).max(50),
    mode: z.enum(['command', 'confirm']),
  });

  app.post('/api/stt', express.json({ limit: '8mb' }), async (req, res) => {
    const parsed = sttBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.json({ error: 'invalid_request' });
      return;
    }
    if (config.sttProvider === 'disabled') {
      res.json({ error: 'stt_disabled' });
      return;
    }
    try {
      const result = await transcribe({
        ...parsed.data,
        format: 'wav',
      }, {
        provider: config.sttProvider,
        apiKey: config.sttApiKey ?? '',
        model: config.sttModel ?? 'openai/whisper-large-v3',
        timeoutMs: config.sttTimeoutMs ?? 8000,
        localUrl: config.localSttUrl ?? 'http://localhost:8001/transcribe',
        referer: config.llm.referer,
        title: config.llm.title,
        fetchImpl: config.sttFetchImpl ?? config.llm.fetchImpl,
      });
      res.json(result);
    } catch (error) {
      const kind = (error as any)?.kind ?? 'provider';
      const status = kind === 'timeout' ? 504 : 502;
      res.status(status).json({ error: kind });
    }
  });

  // Production static serving. In dev, Vite serves the frontend and proxies /api.
  const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  return app;
}

const invokedDirectly = process.argv[1]
  ? import.meta.url === pathToFileURL(process.argv[1]).href
  : false;

if (invokedDirectly) {
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? '3000');
  createApp().listen(port, () => {
    // Never log request bodies, transcripts, audio or keys.
    console.log(`Bol Khata API listening on port ${port}`);
  });
}
