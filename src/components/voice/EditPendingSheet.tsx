import React, { useEffect, useState } from 'react';
import { NumberPad } from '@/components/ui/Inputs';
import { Button } from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { formatItemsList } from '@/lib/ledgerEngine';
import { formatINR, rupeesToPaise } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';
import type { PendingAction } from '@/types/ledger';

export function EditPendingSheet({
  open,
  onClose,
  pending,
}: {
  open: boolean;
  onClose: () => void;
  pending: PendingAction | null;
}) {
  const { store, updatePendingAction, t } = useLedger();
  const [customerId, setCustomerId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [kind, setKind] = useState<'credit_sale' | 'cash_sale' | 'payment'>('credit_sale');
  const [itemsText, setItemsText] = useState<string>('');

  useEffect(() => {
    if (!pending) return;
    setCustomerId(pending.customerId ?? '');
    setAmountStr(String(Math.round(pending.amountPaise / 100)));
    if (pending.kind === 'cash_sale' || pending.kind === 'payment') {
      setKind(pending.kind);
    } else {
      setKind('credit_sale');
    }
    setItemsText(formatItemsList(pending.items));
  }, [pending]);

  if (!pending) return null;

  const handleApply = () => {
    const cust = store.customers.find((c) => c.id === customerId);
    const nextAmountPaise = rupeesToPaise(Number(amountStr || '0'));
    if (nextAmountPaise <= 0) return;

    const parsedItems = itemsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name }));

    updatePendingAction({
      ...pending,
      kind:
        pending.kind === 'undo' || pending.kind === 'adjustment' || pending.kind === 'add_customer'
          ? pending.kind
          : kind,
      customerId: cust?.id,
      customerName: cust?.name,
      customerMatchStatus: cust ? 'exact' : 'walkin',
      amountPaise: nextAmountPaise,
      items: parsedItems,
      uncertainFields: [],
    });
    onClose();
  };

  return (
    <ResponsiveSheet open={open} onClose={onClose} title={`${t('edit')} Entry`}>
      <div className="space-y-4">
        {/* Type selector */}
        {pending.kind !== 'undo' && pending.kind !== 'adjustment' && (
          <div className="grid grid-cols-3 gap-2 p-1 bg-paper-dark rounded-[14px] border border-mist">
            {(
              [
                { id: 'credit_sale', label: t('credit') },
                { id: 'cash_sale', label: t('cash') },
                { id: 'payment', label: t('payment') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKind(opt.id)}
                className={`min-h-[44px] rounded-[10px] text-sm font-bold cursor-pointer ${
                  kind === opt.id ? 'bg-ink text-white' : 'text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Customer picker */}
        <div>
          <label className="block text-sm font-semibold text-ink mb-1">
            {t('tabCustomers')}
          </label>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="w-full min-h-[48px] px-3 rounded-[12px] bg-white border-2 border-mist text-ink font-medium"
          >
            <option value="">{t('walkInCustomer')}</option>
            {store.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Amount display + NumberPad */}
        <div>
          <label className="block text-sm font-semibold text-ink mb-1">Amount</label>
          <div className="min-h-[54px] px-4 rounded-[12px] bg-white border-2 border-gold flex items-center justify-between mb-2">
            <span className="text-text-muted font-semibold">INR</span>
            <span className="text-3xl font-bold font-money text-ink">
              {formatINR(rupeesToPaise(Number(amountStr || '0')))}
            </span>
          </div>
          <NumberPad value={amountStr} onChange={setAmountStr} />
        </div>

        {/* Items input */}
        {kind !== 'payment' && (
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Items (comma separated)
            </label>
            <input
              type="text"
              value={itemsText}
              onChange={(e) => setItemsText(e.target.value)}
              placeholder="2 kg atta, 1 Maggi"
              className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-white border-2 border-mist text-ink"
            />
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="primary" fullWidth onClick={handleApply}>
            Update & Read Back
          </Button>
        </div>
      </div>
    </ResponsiveSheet>
  );
}
