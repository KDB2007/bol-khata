"""Reference local speech-to-text server using faster-whisper.

Run:
    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn app:app --port 8001

Then set STT_PROVIDER=local in .env.
"""

import os
import tempfile
import wave

import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from faster_whisper import WhisperModel

app = FastAPI(title="Bol Khata local STT")

model_size = os.environ.get("WHISPER_MODEL", "small")
model = WhisperModel(model_size, device="cpu", compute_type="int8")


def read_wav_samples(path: str) -> np.ndarray:
    """Decode our 16 kHz mono PCM WAV without relying on PyAV's file API."""
    with wave.open(path, "rb") as wav:
        channels = wav.getnchannels()
        sample_rate = wav.getframerate()
        frames = wav.readframes(wav.getnframes())
    samples = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    if sample_rate != 16000:
        count = int(len(samples) * 16000 / sample_rate)
        positions = np.linspace(0, len(samples), count, endpoint=False)
        samples = np.interp(positions, np.arange(len(samples)), samples).astype(np.float32)
    return samples


@app.post("/transcribe")
def transcribe(
    file: UploadFile = File(...),
    language: str = Form("hi"),
    prompt: str = Form(""),
):
    # Sync endpoint: FastAPI runs it in a worker thread, so a long transcription
    # no longer blocks the event loop (health probes stay responsive).
    # A per-request temp directory avoids collisions between concurrent uploads.
    with tempfile.TemporaryDirectory(prefix="bolkhata-") as workdir:
        filename = os.path.basename(file.filename or "audio.wav")
        path = os.path.join(workdir, filename)
        with open(path, "wb") as output:
            output.write(file.file.read())

        # 'auto' lets Whisper detect Hindi, Kannada or Hinglish per clip. A fixed
        # 'hi'/'kn' value is still honoured when the shopkeeper has chosen one.
        detected_language = None if language == 'auto' else language
        segments, _info = model.transcribe(
            read_wav_samples(path),
            language=detected_language,
            vad_filter=True,
            initial_prompt=prompt or None,
            condition_on_previous_text=False,
        )
        text = " ".join(segment.text.strip() for segment in segments if segment.text.strip())
        return {"text": text}
