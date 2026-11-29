import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import type { UILanguage } from '@/types/ledger';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'success';
  size?: 'lg' | 'md' | 'sm';
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'lg',
  fullWidth = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const sizeClasses =
    size === 'lg'
      ? 'min-h-[56px] px-6 py-3 text-[1.0625rem] font-semibold'
      : size === 'md'
        ? 'min-h-[46px] px-4 py-2 text-[0.95rem] font-semibold'
        : 'min-h-[44px] px-3.5 py-1.5 text-sm font-medium';

  const variantClasses = {
    primary:
      'bg-gold text-ink hover:brightness-95 active:scale-[0.99] shadow-[0_2px_8px_rgba(232,163,23,0.28)] disabled:bg-mist disabled:text-text-muted disabled:shadow-none',
    secondary:
      'bg-white text-ink border-2 border-mist hover:border-ink/30 hover:bg-paper-dark/40 active:scale-[0.99] disabled:opacity-50',
    ghost:
      'bg-transparent text-ink hover:bg-mist/50 active:bg-mist/80 disabled:opacity-50',
    destructive:
      'bg-chili text-white hover:brightness-95 active:scale-[0.99] disabled:opacity-50',
    success:
      'bg-green text-white hover:brightness-95 active:scale-[0.99] disabled:opacity-50',
  }[variant];

  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-full transition-all duration-150 cursor-pointer disabled:cursor-not-allowed ${sizeClasses} ${variantClasses} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({
  children,
  className = '',
  onClick,
  dark = false,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  dark?: boolean;
}) {
  const base = dark
    ? 'bg-ink text-white border border-ink-2'
    : 'bg-white text-ink border border-mist/90';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left rounded-[20px] p-4 shadow-[var(--shadow-card)] transition-all duration-200 hover:border-gold/70 hover:shadow-md cursor-pointer ${base} ${className}`}
      >
        {children}
      </button>
    );
  }

  return (
    <div className={`rounded-[20px] p-4 shadow-[var(--shadow-card)] ${base} ${className}`}>
      {children}
    </div>
  );
}

export function ValueHighlight({
  value,
  children,
  className = '',
}: {
  value: number | string;
  children: React.ReactNode;
  className?: string;
}) {
  const prevRef = useRef(value);
  const [flashKey, setFlashKey] = useState(0);

  useEffect(() => {
    if (prevRef.current !== value) {
      prevRef.current = value;
      setFlashKey((k) => k + 1);
    }
  }, [value]);

  return (
    <span
      key={flashKey}
      className={`inline-block px-1 -mx-1 ${flashKey > 0 ? 'animate-value-flash' : ''} ${className}`}
    >
      {children}
    </span>
  );
}

export function Badge({
  variant,
  children,
}: {
  variant: 'overdue' | 'advance' | 'new' | 'rules' | 'muted';
  children: React.ReactNode;
}) {
  const styles = {
    overdue: 'bg-chili-soft text-chili border border-chili/30',
    advance: 'bg-green-soft text-green border border-green/30',
    new: 'bg-gold-soft text-ink border border-gold/50',
    rules: 'bg-paper-dark text-ink border border-mist',
    muted: 'bg-paper text-text-muted border border-mist',
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold leading-tight ${styles}`}
    >
      {variant === 'overdue' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
      {variant === 'rules' && <Sparkles className="w-3 h-3 shrink-0 text-gold" />}
      {children}
    </span>
  );
}

export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[44px] px-4 py-1.5 rounded-[12px] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
        active
          ? 'bg-ink text-white shadow-xs'
          : 'bg-white text-ink border border-mist hover:bg-paper-dark/60'
      }`}
    >
      {children}
    </button>
  );
}

const AVATAR_PALETTE = [
  'bg-[#FDE6B8] text-[#1B1F3B]',
  'bg-[#DCEFE6] text-[#1B1F3B]',
  'bg-[#FADAD3] text-[#1B1F3B]',
  'bg-[#E1E5F7] text-[#1B1F3B]',
  'bg-[#EFE3D0] text-[#1B1F3B]',
];

export function CustomerAvatar({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const colorClass = AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
  const initials = Array.from(name.trim())[0]?.toUpperCase() || '?';
  const dims =
    size === 'lg'
      ? 'w-14 h-14 text-xl'
      : size === 'sm'
        ? 'w-9 h-9 text-sm'
        : 'w-11 h-11 text-base';

  return (
    <div
      aria-hidden="true"
      className={`${dims} ${colorClass} rounded-full flex items-center justify-center font-bold shrink-0 border border-ink/10`}
    >
      {initials}
    </div>
  );
}

export function LanguageSwitcher({
  value,
  onChange,
  compact = false,
}: {
  value: UILanguage;
  onChange: (lang: UILanguage) => void;
  compact?: boolean;
}) {
  const options: { id: UILanguage; label: string; full: string }[] = [
    { id: 'en', label: 'EN', full: 'English' },
    { id: 'hi', label: 'हिं', full: 'हिंदी' },
    { id: 'kn', label: 'ಕನ್ನಡ', full: 'ಕನ್ನಡ' },
  ];

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className="inline-flex items-center bg-paper-dark p-1 rounded-full border border-mist"
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`min-h-[36px] px-3 py-1 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-ink text-white shadow-xs'
                : 'text-ink hover:bg-white/60'
            }`}
          >
            {compact ? opt.label : opt.full}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
      <div className="flex-1">
        <div className="font-medium text-ink">{label}</div>
        {description && <div className="text-sm text-text-muted mt-0.5">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-13 h-8 rounded-full transition-colors shrink-0 cursor-pointer ${
          checked ? 'bg-green' : 'bg-mist'
        }`}
      >
        <span
          className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}

export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  icon,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="p-6 text-center flex flex-col items-center gap-3 border-dashed border-2 border-mist bg-white/80">
      {icon && (
        <div className="w-12 h-12 rounded-full bg-gold-soft text-ink flex items-center justify-center">
          {icon}
        </div>
      )}
      <h3 className="text-lg font-bold text-ink">{title}</h3>
      {description && <p className="text-sm text-text-muted max-w-md">{description}</p>}
      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
          {actionLabel && onAction && (
            <Button variant="primary" size="md" onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <Button variant="secondary" size="md" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
