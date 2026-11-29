import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ResponsiveSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function ResponsiveSheet({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'lg:max-w-lg',
}: ResponsiveSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-ink/50 backdrop-blur-[1px] p-0 lg:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] bg-paper rounded-t-[28px] lg:rounded-[28px] shadow-[var(--shadow-sheet)] border border-mist flex flex-col overflow-hidden animate-sheet-up`}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-mist shrink-0">
          <h2 className="text-xl font-bold text-ink">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="w-11 h-11 rounded-full flex items-center justify-center text-text-muted hover:bg-paper-dark hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
