"""Local, OpenAI-compatible chat-completions server (Ghost Pepper-style on-device LLM).

Runs the same Qwen 3.5 0.8B Q4_K_M GGUF model Ghost Pepper uses for cleanup,
here used for structured intent extraction. No API key and no cloud calls.

Setup:
    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r server/local-llm/requirements.txt
    uvicorn app:app --app-dir server/local-llm --port 8002

The model is downloaded once from Hugging Face and verified against its SHA-256
before use (same integrity check Ghost Pepper performs). Override the URL,
checksum or local path with LOCAL_LLM_MODEL_URL / LOCAL_LLM_MODEL_SHA256 /
LOCAL_LLM_MODEL_PATH. Set LOCAL_LLM_N_GPU_LAYERS=0 for CPU-only machines.
"""

import hashlib
import os
import urllib.request
from pathlib import Path

from fastapi import FastAPI
from llama_cpp import Llama
from pydantic import BaseModel

MODEL_URL = os.environ.get(
    "LOCAL_LLM_MODEL_URL",
    "https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/"
    "6ab461498e2023f6e3c1baea90a8f0fe38ab64d0/Qwen3.5-0.8B-Q4_K_M.gguf",
)
EXPECTED_SHA256 = os.environ.get(
    "LOCAL_LLM_MODEL_SHA256",
    "bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517",
)
MODEL_PATH = Path(os.environ.get("LOCAL_LLM_MODEL_PATH", "models/Qwen3.5-0.8B-Q4_K_M.gguf"))
N_GPU_LAYERS = int(os.environ.get("LOCAL_LLM_N_GPU_LAYERS", "-1"))
# The structured extraction prompt plus few-shots needs more than 4096 tokens.
N_CTX = int(os.environ.get("LOCAL_LLM_N_CTX", "8192"))

app = FastAPI(title="Bol Khata local LLM")
llm: Llama | None = None


def ensure_model() -> None:
    """Download once, streaming in 4 MB chunks, and verify the checksum."""
    if MODEL_PATH.exists() and MODEL_PATH.stat().st_size > 0:
        return
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    partial = MODEL_PATH.with_suffix(".gguf.download")
    digest = hashlib.sha256()
    with urllib.request.urlopen(MODEL_URL) as source, open(partial, "wb") as target:
        while True:
            chunk = source.read(4 * 1024 * 1024)
            if not chunk:
                break
            target.write(chunk)
            digest.update(chunk)
    if digest.hexdigest() != EXPECTED_SHA256:
        partial.unlink(missing_ok=True)
        raise RuntimeError("Downloaded model failed SHA-256 verification")
    partial.replace(MODEL_PATH)


@app.on_event("startup")
def load_model() -> None:
    global llm
    ensure_model()
    llm = Llama(
        model_path=str(MODEL_PATH),
        n_ctx=N_CTX,
        n_gpu_layers=N_GPU_LAYERS,
        verbose=False,
    )


@app.get("/health")
def health() -> dict:
    return {"status": "ok" if llm is not None else "loading", "model": MODEL_PATH.name}


class ChatRequest(BaseModel):
    model: str | None = None
    messages: list[dict]
    temperature: float = 0.0
    response_format: dict | None = None


@app.post("/v1/chat/completions")
def chat_completions(request: ChatRequest) -> dict:
    if llm is None:
        raise RuntimeError("Model is still loading")
    common = {
        "messages": request.messages,
        "temperature": request.temperature,
        "max_tokens": 512,
    }
    if request.response_format and request.response_format.get("type") == "json_object":
        try:
            return llm.create_chat_completion(
                response_format={"type": "json_object"}, **common
            )
        except TypeError:
            # Older llama-cpp-python builds do not accept response_format; the
            # system prompt already instructs the model to emit JSON only.
            pass
    return llm.create_chat_completion(**common)
