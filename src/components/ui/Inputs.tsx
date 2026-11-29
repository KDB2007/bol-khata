import React, { useRef, useState } from 'react';
import { Delete, Mic, Search, X } from 'lucide-react';
import type { VoiceLocale } from '@/types/ledger';
import {
  canCaptureSpeech,
  startSpeechCapture,
  type ActiveCaptureSession,
} from '@/voice/speechCapture';
import { extractSpokenPhoneDigits } from '@/voice/spokenNumbers';

export function PhoneInput({
  value,
  onChange,
  locale = 'hi',
  error,
  showVoiceButton = true,
}: {
  value: string;
  onChange: (digits: string) => void;
  locale?: VoiceLocale;
  error?: string;
  showVoiceButton?: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [tooltip, setTooltip] = useState<string | null>(null);
  const sessionRef = useRef<ActiveCaptureSession | null>(null);

  const handleSayNumber = () => {
    if (listening) {
      sessionRef.current?.stop();
      return;
    }
    if (!canCaptureSpeech()) {
      setTooltip('Speech model unavailable — type your number');
      window.setTimeout(() => setTooltip(null), 3000);
      return;
    }
    setListening(true);
    sessionRef.current = startSpeechCapture(locale, {
      onInterim: (txt) => {
        const d = extractSpokenPhoneDigits(txt);
        if (d) onChange(d);
      },
      onFinal: (txt) => {
        setListening(false);
        const d = extractSpokenPhoneDigits(txt);
        if (d) onChange(d);
      },
      onError: () => {
        setListening(false);
        setTooltip('Speech model unavailable — type your number');
        window.setTimeout(() => setTooltip(null), 3000);
      },
      onEnd: () => setListening(false),
    });
  };

  return (
    <div>
      <div
        className={`min-h-[56px] flex items-center bg-white rounded-[12px] border-2 px-3.5 transition-colors ${
          error ? 'border-chili' : 'border-mist focus-within:border-ink'
        }`}
      >
        <span className="font-bold text-ink pr-3 mr-3 border-r border-mist select-none">
          +91
        </span>
        <input
          type="tel"
          inputMode="numeric"
          maxLength={10}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
          placeholder="98450 12345"
          className="flex-1 bg-transparent text-xl font-semibold tracking-wider text-ink outline-none min-w-0"
          aria-label="10-digit mobile number"
        />
        {showVoiceButton && (
          <div className="relative">
            <button
              type="button"
              onClick={handleSayNumber}
              aria-label="Say your number"
              title="Say your number"
              className={`min-h-[44px] px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                listening
                  ? 'bg-gold text-ink animate-pulse'
                  : 'bg-paper-dark text-ink hover:bg-gold-soft'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span className="hidden sm:inline">
                {listening ? 'Listening...' : 'Say your number'}
              </span>
            </button>
            {tooltip && (
              <div className="absolute right-0 top-full mt-1.5 bg-ink text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap shadow-md z-20">
                {tooltip}
              </div>
            )}
          </div>
        )}
      </div>
      {error && <p className="text-sm text-chili font-medium mt-1.5">{error}</p>}
    </div>
  );
}

export function OtpInput({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (otp: string) => void;
  error?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, idx) => value[idx] ?? '');

  const updateAt = (idx: number, char: string) => {
    const next = [...digits];
    next[idx] = char;
    onChange(next.join(''));
    if (char && idx < 5) {
      refs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) {
      onChange(pasted);
      refs.current[Math.min(5, pasted.length - 1)]?.focus();
    }
  };

  return (
    <div>
      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            maxLength={1}
            value={digit}
            onPaste={handlePaste}
            onChange={(e) => {
              const clean = e.target.value.replace(/\D/g, '').slice(-1);
              updateAt(idx, clean);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !digit && idx > 0) {
                refs.current[idx - 1]?.focus();
              }
            }}
            aria-label={`OTP digit ${idx + 1}`}
            className={`h-14 sm:h-16 text-center text-2xl font-bold font-money bg-white rounded-[12px] border-2 outline-none transition-colors ${
              error ? 'border-chili' : 'border-mist focus:border-gold'
            }`}
          />
        ))}
      </div>
      {error && <p className="text-sm text-chili font-medium mt-2">{error}</p>}
    </div>
  );
}

export function SearchInputWithMic({
  value,
  onChange,
  placeholder,
  locale = 'hi',
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  locale?: VoiceLocale;
}) {
  const [listening, setListening] = useState(false);
  const sessionRef = useRef<ActiveCaptureSession | null>(null);

  const handleVoiceSearch = () => {
    if (listening) {
      sessionRef.current?.stop();
      return;
    }
    if (!canCaptureSpeech()) return;
    setListening(true);
    sessionRef.current = startSpeechCapture(locale, {
      onInterim: (txt) => onChange(txt),
      onFinal: (txt) => {
        setListening(false);
        onChange(txt);
      },
      onError: () => setListening(false),
      onEnd: () => setListening(false),
    });
  };

  return (
    <div className="min-h-[50px] flex items-center bg-white rounded-[12px] border-2 border-mist focus-within:border-ink px-3.5 gap-2">
      <Search className="w-5 h-5 text-text-muted shrink-0" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 bg-transparent text-base text-ink outline-none min-w-0"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="w-9 h-9 rounded-full flex items-center justify-center text-text-muted hover:bg-paper-dark cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      {canCaptureSpeech() && (
        <button
          type="button"
          aria-label="Speak search query"
          onClick={handleVoiceSearch}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            listening ? 'bg-gold text-ink animate-pulse' : 'bg-paper-dark text-ink hover:bg-gold-soft'
          }`}
        >
          <Mic className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function NumberPad({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'BACK'];

  const handleKey = (key: string) => {
    if (key === 'BACK') {
      onChange(value.slice(0, -1));
      return;
    }
    const next = (value + key).replace(/^0+/, '');
    if (next.length <= 7) {
      onChange(next);
    }
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => handleKey(key)}
          className="min-h-[52px] rounded-[12px] bg-white border border-mist hover:bg-paper-dark active:scale-95 text-xl font-bold font-money text-ink flex items-center justify-center cursor-pointer"
        >
          {key === 'BACK' ? <Delete className="w-5 h-5" /> : key}
        </button>
      ))}
    </div>
  );
}
