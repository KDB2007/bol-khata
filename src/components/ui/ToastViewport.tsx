import React from 'react';
import { CheckCircle2, Info, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { useLedger } from '@/state/LedgerContext';

export function ToastViewport() {
  const { toasts, dismissToast, undoLatest, t } = useLedger();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-md pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'warning' || toast.tone === 'error'
              ? TriangleAlert
              : Info;
        const toneClasses =
          toast.tone === 'success'
            ? 'bg-ink text-white border-green'
            : toast.tone === 'warning' || toast.tone === 'error'
              ? 'bg-chili text-white border-chili'
              : 'bg-ink text-white border-gold';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-[16px] shadow-[var(--shadow-elevated)] border-l-4 ${toneClasses} animate-sheet-up`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Icon className="w-5 h-5 text-gold shrink-0" />
              <span className="text-sm font-medium truncate">{toast.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {toast.canUndo && (
                <button
                  type="button"
                  onClick={() => {
                    dismissToast(toast.id);
                    undoLatest();
                  }}
                  className="px-3 py-1.5 rounded-full bg-gold text-ink text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('undo')}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
                className="p-1 text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
