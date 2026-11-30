# Bol Khata — बोल खाता

Voice-first credit ledger (udhaar khata) for Indian shopkeepers. This is v2:
v1's full feature set on an improved React 19 / Vite 8 / Tailwind 4 UI, with a
deployable Express backend and the Ghost Pepper-inspired speech-to-text stack.

![Bol Khata dashboard showing outstanding dues, overdue reminders and the voice assistant](docs/dashboard.png)

## Run

### Docker (recommended for judges — one command, no keys or .env needed)

```bash
docker compose up --build
# open http://localhost:3000
```

The container builds the SPA and the Express API, then serves both from a
single process on port `3000`. `docker compose down` stops it. No API keys,
`.env` file or local Python services are required to start: the app opens on
the landing screen immediately, typed commands work offline, and the mic shows
a clear "key/service not set" state when speech services are unavailable.

### Local development

```bash
pnpm install
cp .env.example .env       # optional; defaults are 100% local, no key needed
pnpm dev                   # Express on :3000, Vite dev server on $PORT (8443)
```

Production (Express serves the built SPA and `/api` on one port):

```bash
pnpm build
pnpm start                 # API_PORT or PORT, default 3000
```

Checks: `pnpm typecheck`, `pnpm smoke`. The STT bake-off needs recorded clips
(see `fixtures/audio/README.md`) before `BAKEOFF_PROVIDERS=local pnpm bakeoff`.

## Keys not set (read this first)

Nothing secret is committed, and no key is needed to start. `OPENROUTER_API_KEY`
is empty, `.env` is git-ignored, and only `.env.example` is tracked. Model
weights and Python virtualenvs are git-ignored too. A fresh clone or
`docker compose up` therefore starts in **offline mode**:

- the landing screen and the full ledger render normally on port 3000 — no
  default server page, no crash;
- typed commands and the offline rule parser work end to end;
- `/api/health` reports `stt: "disabled"` when no local speech service is running;
- the mic stays tappable by design, but a transcription with no service behind it
  reports an error, and after two failures the typed-command box appears
  automatically. The voice bar shows the active engine (`Server (local)`).

This is the intended "key not set / service not set" state required by the
submission rules. To see speech-to-text actually work, repeat the setup below —
this is exactly what we did while building and testing the prototype.

## Speech-to-text (Ghost Pepper-style stack)

The browser captures microphone audio with an AudioWorklet, downsamples it to
16 kHz mono WAV and posts it to `/api/stt`. The server forwards it to either the
local faster-whisper service or OpenRouter. Language is **auto-detected per clip**,
so Hindi, Kannada and Hinglish work regardless of the UI language; the Whisper
prompt carries a bilingual vocabulary and a language-preservation hint. The
default local model is `small` (good Hindi/Kannada accuracy); `base` is faster
but weaker on Kannada. Before the transcript reaches the parser it is sanitized
deterministically (Whisper artefact tags, `<think>` blocks, filler phrases, long
repetitions and RMS/duration gates). No model may rewrite an amount or a name.

Customer names plus learned name corrections are sent as a 200-character
vocabulary hint with the Ghost Pepper language-preservation instruction
("Preserve original language; do not translate to English."). Corrections of the
form "Ramesh nahi, Rakesh" are learned only when the corrected spelling resolves
exactly to a known customer and the misheard spelling matches nobody; the
mishearing is attached as an alias and corrected names are prioritised in the
next hint. Amounts, quantities and item words are never learned.

Browser Web Speech capture has been removed entirely — the local Whisper model
is the only speech-to-text path. If the model or API server is unreachable, the
mic reports that clearly and typed commands remain available. The active engine
and the last transcription latency are shown in the voice bar and in Settings.

### Local services (zero credit, on-device)

```bash
# Speech-to-text — faster-whisper, port 8001
python3 -m venv server/local-stt/.venv
source server/local-stt/.venv/bin/activate
pip install -r server/local-stt/requirements.txt
uvicorn app:app --app-dir server/local-stt --port 8001

# Intent extractor — Qwen GGUF via llama.cpp, port 8002 (optional)
python3 -m venv server/local-llm/.venv
source server/local-llm/.venv/bin/activate
pip install -r server/local-llm/requirements.txt
uvicorn app:app --app-dir server/local-llm --port 8002
```

`GET /api/health` reports `llm` and `stt` status. The rule parser runs every
acceptance flow offline; turning **Fast mode** off enables the optional
`/api/extract` LLM path with silent fallback on timeout/invalid/low-confidence
results. Cloud STT/LLM via OpenRouter is opt-in through `.env`; keys stay server
side and are never logged. Microphone capture needs HTTPS or localhost.

### How we got speech-to-text working (what we actually did)

1. **Own capture pipeline, no browser dictation.** `src/voice/speechCapture.ts`
   and `src/lib/audio/*` use an AudioWorklet to record, downsample to 16 kHz mono
   and encode WAV, then POST it to `/api/stt`. Web Speech was deliberately
   removed so there is a single, predictable capture path.
2. **Local Whisper server, zero credit.** In `server/local-stt/` we created a
   Python venv from `requirements.txt` (`fastapi`, `uvicorn`, `faster-whisper`,
   `python-multipart`) and started `app.py` on port 8001 with
   `WHISPER_MODEL=small`, CPU/int8. faster-whisper downloads the model weights
   from Hugging Face on first launch and caches them locally. The venv and the
   weight cache are **not** in the repo, so a fresh clone must repeat this step;
   until then `/api/health` reports `stt: "disabled"` as documented above.
3. **Ghost Pepper-style prompt layer.** A 200-character hint carries customer
   names, learned name corrections and domain words (udhaar, baaki, kilo, ...)
   plus "preserve original language; do not translate to English". Language is
   auto-detected per clip, so Hindi, Kannada and Hinglish work regardless of the
   UI language.
4. **Deterministic cleanup before parsing.** Whisper artefact tags, `<think>`
   blocks, filler phrases and long repetitions are stripped in `src/lib/*`, with
   RMS/duration gates. No model may rewrite an amount or a name — all money math
   stays in the rule engine.
5. **Verified offline.** `pnpm smoke` and `pnpm typecheck` run with no keys.
   To repeat the STT bake-off, record the clips listed in
   `fixtures/audio/README.md` and run `BAKEOFF_PROVIDERS=local pnpm bakeoff`.
   The voice bar shows the engine and last transcription latency during a demo.
6. **Cloud path, optional and not used here.** Set `STT_PROVIDER=openrouter` and
   a real `OPENROUTER_API_KEY` in a local `.env` to skip the Python service
   entirely. That needs a key and credit; no key is present in this repo, and
   keys stay server-side and are never logged.

## What's included

- Dashboard KPIs, FIFO aging buckets, top dues, daily brief, 7/30-day charts,
  item-frequency report and overdue reminders with draft WhatsApp/UPI links.
- Voice commands for sales (credit/cash/part-payment), payments, full-balance
  settlement, write-offs, corrections, undo, balance/history/period queries,
  customer creation, phone/language edits, reminders and navigation.
- Confirmation cards with disambiguation, amount/customer prompts, overdue,
  duplicate and overpayment warning gates, auto re-listen after questions,
  repeat, help, stop and language switching.
- Per-profile ledger isolation, JSON/CSV backups with ledger verification,
  typed-command fallback, developer trace panel, PWA shell and offline rules.

See `plans/bol-khata-prototype.md` for the original v2 design notes and
`fixtures/audio/README.md` for the STT bake-off fixture format.
