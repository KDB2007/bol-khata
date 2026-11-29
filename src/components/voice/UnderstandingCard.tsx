import React, { useState } from 'react';
import { AlertTriangle, Check, Edit3, HelpCircle, Pencil, X } from 'lucide-react';
import { Badge, Button, CustomerAvatar } from '@/components/ui/Primitives';
import { formatItemsList } from '@/lib/ledgerEngine';
import { formatINR } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';
import type { PendingAction } from '@/types/ledger';
import { buildPlainUnderstoodSummary } from '@/voice/dialogueController';

export function UnderstandingCard({
  pending,
  onEditOpen,
}: {
  pending: PendingAction;
  onEditOpen: () => void;
}) {
  const {
    t,
    uiLanguage,
    store,
    confirmPending,
    discardPending,
    runUtterance,
  } = useLedger();

  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState(pending.transcript);

  const summary = buildPlainUnderstoodSummary(pending, uiLanguage, store.events);
  const itemsLabel = formatItemsList(pending.items);
  const isCustomerUncertain = pending.uncertainFields.includes('customer');
  const isAmountUncertain = pending.uncertainFields.includes('amount');

  const handleResubmitTranscript = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTranscript.trim()) return;
    setEditingTranscript(false);
    // Discard current pending ref internally by re-evaluating fresh transcript
    discardPending();
    window.setTimeout(() => {
      runUtterance(draftTranscript.trim(), { simulated: false });
    }, 50);
  };

  return (
    <div className="rounded-[20px] bg-white border-2 border-gold shadow-[var(--shadow-elevated)] p-4 space-y-4">
      {/* Header row with title + Rules badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
          {t('pendingEntryTitle')}
        </span>
        <Badge variant="rules">{t('rulesBadge')}</Badge>
      </div>

      {/* Heard transcript row + pencil edit */}
      <div className="bg-paper rounded-[12px] p-3 border border-mist">
        <div className="flex items-center justify-between gap-2 text-xs text-text-muted mb-1">
          <span>{t('heardLabel')}</span>
          {!editingTranscript && (
            <button
              type="button"
              onClick={() => {
                setDraftTranscript(pending.transcript);
                setEditingTranscript(true);
              }}
              className="inline-flex items-center gap-1 text-ink font-semibold hover:underline cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              {t('edit')}
            </button>
          )}
        </div>

        {editingTranscript ? (
          <form onSubmit={handleResubmitTranscript} className="space-y-2">
            <input
              type="text"
              value={draftTranscript}
              onChange={(e) => setDraftTranscript(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-[10px] bg-white border border-ink text-sm text-ink outline-none"
              autoFocus
            />
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" variant="primary">
                Re-understand
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditingTranscript(false)}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm font-medium text-ink italic">“{pending.transcript}”</p>
        )}
      </div>

      {/* Understood plain-language summary + large Rupee amount */}
      <div>
        <div className="text-xs text-text-muted mb-1">{t('understoodLabel')}</div>
        <p className="text-base font-semibold text-ink">{summary}</p>
        {pending.amountPaise > 0 && (
          <div className="mt-2 flex items-baseline gap-3 flex-wrap">
            <span className="text-3xl sm:text-4xl font-bold font-money text-ink">
              {formatINR(pending.amountPaise)}
            </span>
            {pending.kind === 'part_payment_sale' && pending.paidNowPaise !== undefined && (
              <span className="text-sm font-semibold text-text-muted">
                Paid now: {formatINR(pending.paidNowPaise)} • Due:{' '}
                <strong className="text-chili">
                  {formatINR(Math.max(0, pending.amountPaise - pending.paidNowPaise))}
                </strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Field chips */}
      <div className="flex flex-wrap items-center gap-2">
        {pending.customerName ? (
          <span
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[12px] text-sm font-semibold border ${
              isCustomerUncertain
                ? 'bg-gold-soft border-gold text-ink'
                : 'bg-paper border-mist text-ink'
            }`}
          >
            <CustomerAvatar name={pending.customerName} size="sm" />
            <span>{pending.customerName}</span>
            <span className="text-xs px-1.5 py-0.5 rounded-full bg-white border border-mist text-text-muted">
              {pending.customerMatchStatus === 'exact'
                ? 'Exact'
                : pending.customerMatchStatus === 'similar'
                  ? 'Similar ?'
                  : 'New'}
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] text-xs font-semibold bg-paper border border-mist text-text-muted">
            {t('walkInCustomer')}
          </span>
        )}

        {itemsLabel && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] text-xs font-semibold bg-paper border border-mist text-ink">
            {itemsLabel}
          </span>
        )}

        <span
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-[12px] text-xs font-bold ${
            pending.kind === 'payment'
              ? 'bg-green-soft text-green'
              : pending.kind === 'cash_sale'
                ? 'bg-paper-dark text-ink'
                : 'bg-gold-soft text-ink'
          }`}
        >
          {pending.kind === 'credit_sale' || pending.kind === 'part_payment_sale'
            ? t('credit')
            : pending.kind === 'cash_sale'
              ? t('cash')
              : pending.kind === 'payment'
                ? t('payment')
                : pending.kind === 'undo'
                  ? t('undo')
                  : pending.kind === 'adjustment'
                    ? t('adjustment')
                    : t('newBadge')}
        </span>

        {isAmountUncertain && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[12px] text-xs font-bold bg-gold-soft border border-gold text-ink">
            <HelpCircle className="w-3.5 h-3.5" /> Amount ?
          </span>
        )}
      </div>

      {/* Validation warnings (overdue heads-up, unusual amount, duplicate, overpayment) */}
      {pending.warnings.length > 0 && (
        <div className="space-y-2">
          {pending.warnings.map((w, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2.5 p-3 rounded-[12px] bg-chili-soft border border-chili/30 text-sm text-ink"
            >
              <AlertTriangle className="w-4 h-4 text-chili shrink-0 mt-0.5" />
              <span className="font-medium">{w.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Large Yes / No / Edit buttons */}
      <div className="grid grid-cols-12 gap-2.5 pt-1">
        <Button
          variant="primary"
          size="lg"
          onClick={confirmPending}
          className="col-span-6"
        >
          <Check className="w-5 h-5" />
          {t('yes')}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          onClick={discardPending}
          className="col-span-3 !px-3"
        >
          <X className="w-5 h-5" />
          {t('no')}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          onClick={onEditOpen}
          className="col-span-3 !px-3 border border-mist"
        >
          <Edit3 className="w-4 h-4" />
          {t('edit')}
        </Button>
      </div>
    </div>
  );
}
