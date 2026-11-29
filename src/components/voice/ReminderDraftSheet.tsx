import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, SkipForward, Volume2 } from 'lucide-react';
import { fillTemplate, REMINDER_TEMPLATES } from '@/i18n/translations';
import { computeCustomerAging } from '@/lib/ledgerEngine';
import { formatINR, formatSpokenRupees, paiseForUrl } from '@/lib/money';
import { Button, CustomerAvatar } from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { useLedger } from '@/state/LedgerContext';
import type { Customer, VoiceLocale } from '@/types/ledger';

export function ReminderDraftSheet({
  customer,
  open,
  onClose,
  queueStatus,
  onNextInQueue,
}: {
  customer: Customer | null;
  open: boolean;
  onClose: () => void;
  queueStatus?: { index: number; total: number };
  onNextInQueue?: () => void;
}) {
  const { store, markReminderSent, pushToast, speakArbitrary, t } = useLedger();
  const [draftLang, setDraftLang] = useState<VoiceLocale>('hi');
  const [message, setMessage] = useState('');

  const aging = customer
    ? computeCustomerAging(customer.id, store.events)
    : null;
  const duePaise = aging
    ? aging.overduePaise > 0
      ? aging.overduePaise
      : Math.max(0, aging.balancePaise)
    : 0;

  const buildDefaultMessage = (cust: Customer, lang: VoiceLocale, amountPaise: number) => {
    const base = fillTemplate(REMINDER_TEMPLATES[lang], {
      name: cust.name,
      shop: store.settings.shopName || 'Sri Lakshmi Stores',
      amount: formatSpokenRupees(amountPaise),
    });
    if (store.settings.upiId) {
      // v1 parity: include a tappable UPI deep link with the exact due amount.
      const upi = `upi://pay?pa=${encodeURIComponent(store.settings.upiId)}&pn=${encodeURIComponent(store.settings.shopName || 'Bol Khata')}&am=${paiseForUrl(amountPaise)}&cu=INR`;
      const upiLine =
        lang === 'kn'
          ? `\nUPI ಮೂಲಕ ಪಾವತಿಸಿ: ${upi}`
          : `\nUPI से भुगतान करें: ${upi}`;
      return base + upiLine;
    }
    return base;
  };

  useEffect(() => {
    if (!customer) return;
    const lang = customer.language || 'hi';
    setDraftLang(lang);
    setMessage(buildDefaultMessage(customer, lang, duePaise));
  }, [customer?.id, open]);

  if (!customer || !aging) return null;

  const handleSwitchDraftLang = (lang: VoiceLocale) => {
    setDraftLang(lang);
    setMessage(buildDefaultMessage(customer, lang, duePaise));
  };

  const handleOpenWhatsApp = () => {
    const encoded = encodeURIComponent(message);
    const cleanPhone = customer.phone?.replace(/\D/g, '').slice(-10);
    const url = cleanPhone
      ? `https://wa.me/91${cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      pushToast({ message: 'Reminder copied to clipboard', tone: 'success' });
    } catch {
      pushToast({ message: 'Copied message', tone: 'info' });
    }
  };

  const handleMarkSent = () => {
    markReminderSent(customer.id, duePaise);
    if (onNextInQueue) {
      onNextInQueue();
    } else {
      onClose();
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={
        queueStatus
          ? `Remind All (${queueStatus.index + 1} of ${queueStatus.total})`
          : `WhatsApp Reminder`
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-[16px] bg-white border border-mist">
          <div className="flex items-center gap-3">
            <CustomerAvatar name={customer.name} />
            <div>
              <div className="font-bold text-ink">{customer.name}</div>
              <div className="text-xs text-text-muted">
                {customer.phone ? `+91 ${customer.phone}` : 'No phone saved (opens contact picker)'}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xl font-bold font-money text-chili">
              {formatINR(duePaise)}
            </div>
            {aging.oldestOverdueDays > 0 && (
              <div className="text-xs text-text-muted">
                {aging.oldestOverdueDays} days old
              </div>
            )}
          </div>
        </div>

        {/* Message language toggle */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Message Language
          </span>
          <div className="inline-flex rounded-full bg-paper-dark p-1 border border-mist">
            <button
              type="button"
              onClick={() => handleSwitchDraftLang('hi')}
              className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                draftLang === 'hi' ? 'bg-ink text-white' : 'text-ink'
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => handleSwitchDraftLang('kn')}
              className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                draftLang === 'kn' ? 'bg-ink text-white' : 'text-ink'
              }`}
            >
              ಕನ್ನಡ
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full p-3.5 rounded-[16px] bg-white border-2 border-mist focus:border-ink text-base text-ink outline-none"
        />

        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="success" size="lg" onClick={handleOpenWhatsApp}>
            <ExternalLink className="w-4 h-4" />
            {t('openWhatsApp')}
          </Button>
          <Button variant="primary" size="lg" onClick={handleMarkSent}>
            <Check className="w-4 h-4" />
            {t('markAsSent')}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="secondary" size="md" onClick={handleCopy}>
            <Copy className="w-4 h-4" />
            {t('copyMessage')}
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => speakArbitrary(message, draftLang)}
          >
            <Volume2 className="w-4 h-4" />
            {t('playAloud')}
          </Button>
        </div>

        {queueStatus && onNextInQueue && (
          <div className="pt-2 border-t border-mist flex justify-end">
            <Button variant="ghost" size="md" onClick={onNextInQueue}>
              <SkipForward className="w-4 h-4" />
              Skip to Next
            </Button>
          </div>
        )}

        <p className="text-xs text-text-muted text-center">{t('remindConsent')}</p>
      </div>
    </ResponsiveSheet>
  );
}
