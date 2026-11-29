# Audio fixtures for the STT bake-off

Record these **10 sentences** as separate mono `.wav` files in this directory.
Use a known-good microphone, normal speaking pace, and name the files exactly
as below so `npm run bakeoff` can find them.

| Filename | Language | Sentence |
|---|---|---|
| `01_hi_credit.wav` | Hinglish | "Ramesh ko 2 kilo chawal aur ek tel packet, 250 rupaye udhaar." |
| `02_hi_payment.wav` | Hinglish | "Ramesh ne 100 rupaye diye." |
| `03_hi_balance.wav` | Hinglish | "Ramesh ka kitna baaki hai?" |
| `04_hi_correction.wav` | Hinglish | "Nahi nahi, chawal teen kilo kar do." |
| `05_hi_numberwords.wav` | Hinglish | "Suresh ko do sau assi rupaye udhaar." |
| `06_kn_credit.wav` | Kannada | "ರಮೇಶ್ ಗೆ ನೂರು ರೂಪಾಯಿ ಉದ್ರಿ" |
| `07_kn_payment.wav` | Kannada | "ರಮೇಶ್ ಅವರು ನೂರು ರೂಪಾಯಿ ಕೊಟ್ಟರು." |
| `08_kn_balance.wav` | Kannada | "ರಮೇಶ್ ಅವರ ಎಷ್ಟು ಬಾಕಿ ಇದೆ?" |
| `09_kn_correction.wav` | Kannada | "ಇಲ್ಲ ಇಲ್ಲ, ಚಾವಲ ಮೂರು ಕೆಜಿ ಮಾಡಿ." |
| `10_noisy_room.wav` | Hinglish | "Mohan ko 50 rupaye ka doodh, cash" (record with background shop noise) |

Create `expected.json` in this directory with this shape:

```json
{
  "01_hi_credit.wav": {
    "language": "hi",
    "expectedIntent": { "customer": "Ramesh", "amountRupees": 250 },
    "expectedText": "Ramesh ko 2 kilo chawal aur ek tel packet, 250 rupaye udhaar.",
    "durationMs": 2800,
    "peakRms": 0.09
  }
}
```

Only `language` and `expectedIntent` are required. `expectedText` (the sentence
you actually recorded) enables the word-level diff column; `durationMs` and
`peakRms` record the clip's level for future hallucination-filter tuning, and
`correctedTranscript` can hold a human-reviewed transcript. These fields mirror
Ghost Pepper's Transcription Lab fixture format.

**Providers.** Set `BAKEOFF_PROVIDERS=openrouter,local` (default: `STT_PROVIDER`,
or `openrouter`). OpenRouter models come from `BAKEOFF_STT_MODELS` (or
`STT_MODEL`); the local provider uses `WHISPER_MODEL` and `LOCAL_STT_URL`, so it
needs no OpenRouter audio credit:

```
python3 -m venv server/local-stt/.venv
source server/local-stt/.venv/bin/activate
pip install -r server/local-stt/requirements.txt
uvicorn app:app --app-dir server/local-stt --port 8001
BAKEOFF_PROVIDERS=local npm run bakeoff
```

`npm run bakeoff` prints `provider`, `model`, `file`, `transcript`, `intent`,
`match`, transcription and parse latency, and the diff (`[-missing] {+extra}`)
for each file/model pair. It also writes `bakeoff-timings.json` in this directory
so runs can be compared. Use the result to choose `STT_MODEL` or the local model
size.
