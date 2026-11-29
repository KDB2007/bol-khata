/** Print OpenRouter models that can serve /api/v1/audio/transcriptions. */

import 'dotenv/config';

const URL = 'https://openrouter.ai/api/v1/models?output_modalities=transcription';

async function main(): Promise<void> {
  const key = process.env.OPENROUTER_API_KEY;
  const response = await fetch(URL, {
    headers: key ? { Authorization: `Bearer ${key}` } : {},
  });
  if (!response.ok) {
    console.error(`OpenRouter returned ${response.status}`);
    process.exitCode = 1;
    return;
  }
  const payload: any = await response.json();
  const models: any[] = payload?.data ?? [];
  console.log(`STT models (${models.length}):\n`);
  for (const model of models) {
    console.log(`${model.id}\t${model.name ?? ''}`);
  }
  console.log('\nSet STT_MODEL in .env to one of these ids.');
}

void main();
