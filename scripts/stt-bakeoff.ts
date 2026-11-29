/**
 * Compare STT providers/models against recorded fixtures.
 * Add .wav files and fixtures/audio/expected.json (see fixtures/audio/README.md).
 *
 * Providers: BAKEOFF_PROVIDERS=openrouter,local (defaults to STT_PROVIDER or
 * openrouter). OpenRouter models come from BAKEOFF_STT_MODELS; the local
 * faster-whisper server uses WHISPER_MODEL.
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

import { sanitizeTranscript } from '../src/lib/hallucination';
import { parseUtterance } from '../src/voice/ruleParser';
import { buildSttPrompt } from '../server/stt/prompt';
import { formatDiff, wordDiff } from './diff';

const FIXTURES = path.resolve('fixtures/audio');
const TRANSCRIBE_URL = 'https://openrouter.ai/api/v1/audio/transcriptions';
const LOCAL_URL = process.env.LOCAL_STT_URL ?? 'http://localhost:8001/transcribe';

type Expectation = {
  language: 'hi' | 'kn';
  expectedIntent: { customer?: string; amountRupees?: number };
  expectedText?: string;
  durationMs?: number;
  peakRms?: number;
  correctedTranscript?: string;
};

type Row = {
  provider: string;
  model: string;
  file: string;
  transcript: string;
  intent: string;
  match: string;
  transcriptionMs: number;
  parseMs: number;
  diff: string;
};

type Timing = {
  file: string;
  provider: string;
  model: string;
  transcriptionMs: number;
  parseMs: number;
  at: string;
};

function loadExpected(): Record<string, Expectation> {
  const file = path.join(FIXTURES, 'expected.json');
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Expectation>;
}

function timeoutMs(): number {
  return Number(process.env.STT_TIMEOUT_MS ?? 8000);
}

async function transcribeWithOpenRouter(
  base64: string, model: string, language: 'hi' | 'kn', vocabulary: string[],
): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set');

  const call = async (includeHints: boolean) => {
    const body: Record<string, unknown> = {
      model,
      input_audio: { data: base64, format: 'wav' },
    };
    if (includeHints) {
      body.language = language;
      body.prompt = buildSttPrompt(vocabulary, language, 'command');
    }
    return fetch(TRANSCRIBE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(process.env.APP_REFERER ? { 'HTTP-Referer': process.env.APP_REFERER } : {}),
        ...(process.env.APP_TITLE ? { 'X-Title': process.env.APP_TITLE } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs()),
    });
  };

  // Match the app's server/stt/openrouter.ts: retry once without optional hints.
  let response = await call(true);
  if (!response.ok) {
    let detail = '';
    try { detail = await response.text(); } catch { /* ignore */ }
    if (/prompt|language/i.test(detail)) response = await call(false);
    else {
      let code = '';
      try { code = String(JSON.parse(detail)?.error?.code ?? ''); } catch { /* ignore */ }
      throw new Error(`provider returned ${response.status}${code ? ` (${code})` : ''}`);
    }
  }
  if (!response.ok) throw new Error(`provider returned ${response.status}`);
  const payload = await response.json();
  return String(payload?.text ?? '');
}

async function transcribeWithLocal(
  bytes: Buffer, language: 'hi' | 'kn', vocabulary: string[],
): Promise<string> {
  const form = new FormData();
  const wavBytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  form.append('file', new Blob([wavBytes], { type: 'audio/wav' }), 'fixture.wav');
  form.append('language', language);
  form.append('prompt', buildSttPrompt(vocabulary, language, 'command'));
  const response = await fetch(LOCAL_URL, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(timeoutMs()),
  });
  if (!response.ok) throw new Error(`local STT returned ${response.status}`);
  const payload = await response.json();
  return String(payload?.text ?? '');
}

function targets(): Array<{ provider: string; model: string }> {
  const providers = (process.env.BAKEOFF_PROVIDERS ?? process.env.STT_PROVIDER ?? 'openrouter')
    .split(',').map((value) => value.trim()).filter(Boolean);
  const openrouterModels = (process.env.BAKEOFF_STT_MODELS ?? process.env.STT_MODEL ?? 'openai/whisper-large-v3')
    .split(',').map((value) => value.trim()).filter(Boolean);
  const localModel = process.env.WHISPER_MODEL ?? 'small';

  const result: Array<{ provider: string; model: string }> = [];
  for (const provider of providers) {
    if (provider === 'openrouter') {
      for (const model of openrouterModels) result.push({ provider, model });
    } else if (provider === 'local') {
      result.push({ provider, model: `local:${localModel}` });
    } else {
      console.error(`Unknown bake-off provider: ${provider} (use openrouter or local)`);
    }
  }
  return result;
}

async function main(): Promise<void> {
  if (!fs.existsSync(FIXTURES)) {
    console.error(`No fixtures directory at ${FIXTURES}. See fixtures/audio/README.md.`);
    process.exitCode = 1;
    return;
  }
  const wavs = fs.readdirSync(FIXTURES).filter((file) => file.endsWith('.wav')).sort();
  if (!wavs.length) {
    console.error('No .wav fixtures found. See fixtures/audio/README.md.');
    process.exitCode = 1;
    return;
  }

  const expected = loadExpected();
  const combos = targets();
  const rows: Row[] = [];
  const timings: Timing[] = [];

  for (const file of wavs) {
    const bytes = fs.readFileSync(path.join(FIXTURES, file));
    const base64 = bytes.toString('base64');
    const expectation = expected[file];
    const language = expectation?.language ?? 'hi';
    const vocabulary = expectation?.expectedIntent?.customer ? [expectation.expectedIntent.customer] : [];

    for (const { provider, model } of combos) {
      const started = Date.now();
      try {
        // The app applies sanitizeTranscript() before extraction; bake-off must
        // measure the same text the conversation engine will see.
        const raw = provider === 'local'
          ? await transcribeWithLocal(bytes, language, vocabulary)
          : await transcribeWithOpenRouter(base64, model, language, vocabulary);
        const transcript = sanitizeTranscript(raw);
        const transcriptionMs = Date.now() - started;

        const parseStart = Date.now();
        const parsed = parseUtterance(transcript);
        const parseMs = Date.now() - parseStart;

        const customerOk = !expectation?.expectedIntent?.customer
          || parsed.customerQuery === expectation.expectedIntent.customer;
        const amountOk = expectation?.expectedIntent?.amountRupees === undefined
          || parsed.amountRupees === expectation.expectedIntent.amountRupees;
        const diff = expectation?.expectedText
          ? formatDiff(wordDiff(expectation.expectedText, transcript))
          : '';

        rows.push({
          provider, model, file, transcript, intent: parsed.kind,
          match: customerOk && amountOk ? 'MATCH' : 'MISMATCH',
          transcriptionMs, parseMs, diff,
        });
        timings.push({
          file, provider, model, transcriptionMs, parseMs, at: new Date().toISOString(),
        });
      } catch (error) {
        rows.push({
          provider, model, file, transcript: `ERROR: ${(error as Error).message}`,
          intent: '-', match: 'ERROR', transcriptionMs: Date.now() - started, parseMs: 0, diff: '',
        });
      }
    }
  }

  console.log('provider\tmodel\tfile\ttranscript\tintent\tmatch\ttranscription\tparse\tdiff');
  for (const row of rows) {
    console.log([
      row.provider, row.model, row.file, row.transcript, row.intent, row.match,
      `${row.transcriptionMs}ms`, `${row.parseMs}ms`, row.diff,
    ].join('\t'));
  }

  const timingFile = path.join(FIXTURES, 'bakeoff-timings.json');
  fs.writeFileSync(timingFile, `${JSON.stringify(timings, null, 2)}\n`, 'utf8');
  console.log(`Timings written to ${timingFile}`);
}

void main();
