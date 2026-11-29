import React from 'react';
import { Loader2, Mic, Volume2 } from 'lucide-react';
import type { MicState } from '@/types/ledger';

interface MicButtonProps {
  state: MicState;
  onClick: () => void;
  size?: 'md' | 'lg' | 'xl';
  label?: string;
  className?: string;
}

export function MicButton({
  state,
  onClick,
  size = 'lg',
  label = 'Speak command',
  className = '',
}: MicButtonProps) {
  const dims =
    size === 'xl'
      ? 'w-20 h-20'
      : size === 'lg'
        ? 'w-16 h-16'
        : 'w-12 h-12';

  const iconDims = size === 'xl' ? 'w-9 h-9' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';

  const stateColors =
    state === 'listening'
      ? 'bg-gold text-ink ring-4 ring-gold/40'
      : state === 'thinking'
        ? 'bg-ink text-white'
        : state === 'speaking'
          ? 'bg-green text-white'
          : 'bg-gold text-ink hover:brightness-95';

  return (
    <div className={`relative inline-flex items-center justify-center ${className}`}>
      {state === 'listening' && (
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full bg-gold animate-mic-ring pointer-events-none`}
        />
      )}
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={`relative z-10 ${dims} ${stateColors} rounded-full flex items-center justify-center shadow-[0_6px_20px_rgba(27,31,59,0.22)] transition-transform active:scale-95 cursor-pointer`}
      >
        {state === 'thinking' ? (
          <Loader2 className={`${iconDims} animate-spin`} />
        ) : state === 'speaking' ? (
          <Volume2 className={`${iconDims} animate-pulse`} />
        ) : (
          <Mic className={iconDims} strokeWidth={2.2} />
        )}
      </button>
    </div>
  );
}

/**
 * Pure level meter. It is driven by the RMS values already produced by the
 * capture AudioWorklet. It must never call getUserMedia itself — a second
 * microphone stream competed with the recorder and broke start/stop.
 */
export function AudioLevelMeter({ active, level }: { active: boolean; level?: number }) {
  const normalized = Math.max(0, Math.min(1, level ?? 0));
  const levels = Array.from({ length: 7 }, (_, idx) => {
    if (!active) return 18;
    const spread = 1 - Math.abs(idx - 3) / 4;
    return Math.max(18, Math.min(96, Math.round(22 + normalized * 74 * spread)));
  });

  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-1.5 h-8">
      {levels.map((lvl, idx) => (
        <span
          key={idx}
          style={{ height: `${lvl}%` }}
          className={`w-1.5 rounded-full transition-all duration-100 ${
            active ? 'bg-gold' : 'bg-mist'
          }`}
        />
      ))}
    </div>
  );
}
