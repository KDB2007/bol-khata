import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  MessageCircle,
  Mic,
  PlusCircle,
  Wallet,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { StackedAgingBar } from '@/components/ui/Charts';
import { NumberPad, PhoneInput } from '@/components/ui/Inputs';
import {
  Badge,
  Button,
  Card,
  CustomerAvatar,
  EmptyStateCard,
  FilterChip,
  ValueHighlight,
} from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  computeCustomerAging,
  formatItemsList,
  getReversedEventIds,
} from '@/lib/ledgerEngine';
import { formatBalanceDisplay, formatINR, rupeesToPaise } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';
import type { VoiceLocale } from '@/types/ledger';

const DAY_MS = 24 * 60 * 60 * 1000;

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    store,
    t,
    uiLanguage,
    updateCustomer,
    recordManualTransaction,
    setActiveReminderCustomerId,
    toggleMic,
  } = useLedger();

  const customer = store.customers.find((c) => c.id === id);

  const [txSheetMode, setTxSheetMode] = useState<'sale' | 'payment' | 'writeoff' | null>(
    null,
  );
  const [saleKind, setSaleKind] = useState<'credit_sale' | 'cash_sale'>('credit_sale');
  const [amountStr, setAmountStr] = useState('');
  const [itemsInput, setItemsInput] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLang, setEditLang] = useState<VoiceLocale>('hi');
  const [editAliases, setEditAliases] = useState('');

  const aging = useMemo(
    () => (customer ? computeCustomerAging(customer.id, store.events) : null),
    [customer, store.events],
  );

  const historyItems = useMemo(() => {
    if (!customer) return [];
    const evs = store.events
      .filter((e) => e.customerId === customer.id)
      .map((e) => ({ kind: 'event' as const, ts: e.ts, event: e }));
    const rems = store.reminderLogs
      .filter((r) => r.customerId === customer.id)
      .map((r) => ({ kind: 'reminder' as const, ts: r.ts, reminder: r }));
    return [...evs, ...rems].sort((a, b) => b.ts - a.ts);
  }, [customer, store.events, store.reminderLogs]);

  if (!customer || !aging) {
    return (
      <EmptyStateCard
        title="Customer not found"
        actionLabel="Back to Customers"
        onAction={() => navigate('/app/customers')}
      />
    );
  }

  const reversedIds = getReversedEventIds(store.events);
  const bal = formatBalanceDisplay(aging.balancePaise, t('advance'));
  const localeTag =
    uiLanguage === 'kn' ? 'kn-IN' : uiLanguage === 'hi' ? 'hi-IN' : 'en-IN';

  const lastPaymentSummary = aging.lastPaymentTs
    ? `${Math.max(0, Math.floor((Date.now() - aging.lastPaymentTs) / DAY_MS))} days ago, ${formatINR(aging.lastPaymentPaise ?? 0)}`
    : t('noPaymentYet');

  const openEdit = () => {
    setEditName(customer.name);
    setEditPhone(customer.phone ?? '');
    setEditLang(customer.language);
    setEditAliases(customer.aliases.join(', '));
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    updateCustomer(customer.id, {
      name: editName.trim(),
      phone: editPhone || undefined,
      language: editLang,
      aliases: editAliases
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setEditOpen(false);
  };

  const handleSaveManualTx = () => {
    const paise = rupeesToPaise(Number(amountStr || '0'));
    if (paise <= 0 || !txSheetMode) return;
    const items = itemsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name }));

    recordManualTransaction({
      customerId: customer.id,
      type:
        txSheetMode === 'sale'
          ? saleKind
          : txSheetMode === 'payment'
            ? 'payment'
            : 'writeoff',
      amountPaise: paise,
      items: items.length > 0 ? items : undefined,
    });
    setAmountStr('');
    setItemsInput('');
    setTxSheetMode(null);
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => navigate('/app/customers')}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-text-muted hover:text-ink cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('tabCustomers')}
      </button>

      {/* Hero Customer Summary Card */}
      <Card className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <CustomerAvatar name={customer.name} size="lg" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                {customer.name}
              </h1>
              <div className="text-xs text-text-muted mt-0.5">
                {customer.phone ? `+91 ${customer.phone}` : 'No phone'} •{' '}
                {customer.language === 'kn' ? 'ಕನ್ನಡ' : 'हिन्दी'}
              </div>
              {customer.aliases.length > 0 && (
                <div className="text-xs text-text-muted mt-0.5">
                  Aliases: {customer.aliases.join(', ')}
                </div>
              )}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={openEdit} className="border border-mist">
            <Edit3 className="w-4 h-4" />
            {t('edit')}
          </Button>
        </div>

        <div className="pt-2 border-t border-mist grid sm:grid-cols-2 gap-4 items-end">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Current Balance
            </div>
            <div
              className={`text-4xl font-bold font-money mt-1 ${
                bal.isAdvance
                  ? 'text-green'
                  : aging.overduePaise > 0
                    ? 'text-chili'
                    : 'text-ink'
              }`}
            >
              <ValueHighlight value={aging.balancePaise}>{bal.text}</ValueHighlight>
            </div>
            {aging.overduePaise > 0 && (
              <div className="mt-1.5 flex items-center gap-2">
                <Badge variant="overdue">
                  {formatINR(aging.overduePaise)} overdue ({aging.oldestOverdueDays}d)
                </Badge>
              </div>
            )}
          </div>

          <div className="text-sm text-text-muted sm:text-right">
            <div>
              Last payment: <strong className="text-ink">{lastPaymentSummary}</strong>
            </div>
            {aging.avgRepaymentDays !== null && (
              <div className="text-xs mt-0.5">
                Avg repayment time: {aging.avgRepaymentDays} days
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              setSaleKind('credit_sale');
              setAmountStr('');
              setItemsInput('');
              setTxSheetMode('sale');
            }}
          >
            <PlusCircle className="w-4 h-4" />
            {t('recordSale')}
          </Button>

          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              setAmountStr('');
              setTxSheetMode('payment');
            }}
          >
            <Wallet className="w-4 h-4 text-green" />
            {t('recordPayment')}
          </Button>

          <Button
            variant="secondary"
            size="md"
            onClick={() => setActiveReminderCustomerId(customer.id)}
          >
            <MessageCircle className="w-4 h-4 text-green" />
            {t('remindAction')}
          </Button>

          <Button
            variant="secondary"
            size="md"
            onClick={() => toggleMic({ customerId: customer.id })}
          >
            <Mic className="w-4 h-4 text-gold" />
            Speak
          </Button>
        </div>
      </Card>

      {/* Customer Aging Breakdown */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">{t('duesByAge')}</h2>
          {aging.balancePaise > 0 && (
            <button
              type="button"
              onClick={() => {
                setAmountStr(String(Math.round(aging.balancePaise / 100)));
                setTxSheetMode('writeoff');
              }}
              className="text-xs font-semibold text-chili hover:underline cursor-pointer"
            >
              Write off bad debt
            </button>
          )}
        </div>
        <StackedAgingBar
          bucket0to30Paise={aging.bucket0to30Paise}
          bucket31to60Paise={aging.bucket31to60Paise}
          bucket61PlusPaise={aging.bucket61PlusPaise}
        />
      </Card>

      {/* Full Chronological History */}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-ink">{t('customerHistory')}</h2>
        {historyItems.length === 0 ? (
          <p className="text-sm text-text-muted py-4 text-center">
            No entries recorded for {customer.name} yet.
          </p>
        ) : (
          <div className="divide-y divide-mist">
            {historyItems.map((row) => {
              if (row.kind === 'reminder') {
                return (
                  <div
                    key={row.reminder.id}
                    className="py-3 flex items-center justify-between text-xs text-text-muted"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium text-green">
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp reminder marked as sent ({formatINR(row.reminder.overduePaise)})
                    </span>
                    <span>
                      {new Date(row.ts).toLocaleDateString(localeTag, {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                  </div>
                );
              }

              const ev = row.event;
              const isReversed = reversedIds.has(ev.id);
              const itemsStr = formatItemsList(ev.items);

              return (
                <div
                  key={ev.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`font-bold text-sm text-ink ${
                          isReversed ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {ev.type === 'sale'
                          ? ev.payment === 'cash'
                            ? `${t('cash')} Sale`
                            : `${t('credit')} Sale`
                          : ev.type === 'payment'
                            ? t('payment')
                            : ev.type === 'adjustment'
                              ? t('adjustment')
                              : ev.type === 'writeoff'
                                ? t('writeoff')
                                : t('reversed')}
                      </span>
                      {isReversed && <Badge variant="muted">{t('reversed')}</Badge>}
                      <span className="text-xs text-text-muted">
                        {new Date(ev.ts).toLocaleString(localeTag, {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    {itemsStr && (
                      <div
                        className={`text-xs text-text-muted mt-0.5 ${
                          isReversed ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {itemsStr}
                      </div>
                    )}
                  </div>

                  <div
                    className={`font-bold font-money text-lg shrink-0 ${
                      ev.type === 'payment'
                        ? 'text-green'
                        : ev.type === 'writeoff'
                          ? 'text-chili'
                          : 'text-ink'
                    } ${isReversed ? 'line-through opacity-50' : ''}`}
                  >
                    {ev.deltaPaise > 0
                      ? `+${formatINR(ev.deltaPaise)}`
                      : ev.deltaPaise < 0
                        ? `-${formatINR(Math.abs(ev.deltaPaise))}`
                        : formatINR(ev.amountPaise)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Manual NumberPad Sale / Payment / Write-off Sheet */}
      <ResponsiveSheet
        open={txSheetMode !== null}
        onClose={() => setTxSheetMode(null)}
        title={
          txSheetMode === 'sale'
            ? `${t('recordSale')} — ${customer.name}`
            : txSheetMode === 'payment'
              ? `${t('recordPayment')} — ${customer.name}`
              : `Write off balance — ${customer.name}`
        }
      >
        <div className="space-y-4">
          {txSheetMode === 'sale' && (
            <div className="grid grid-cols-2 gap-2 p-1 bg-paper-dark rounded-[12px] border border-mist">
              <button
                type="button"
                onClick={() => setSaleKind('credit_sale')}
                className={`min-h-[44px] rounded-[10px] font-bold text-sm cursor-pointer ${
                  saleKind === 'credit_sale' ? 'bg-ink text-white' : 'text-ink'
                }`}
              >
                {t('credit')}
              </button>
              <button
                type="button"
                onClick={() => setSaleKind('cash_sale')}
                className={`min-h-[44px] rounded-[10px] font-bold text-sm cursor-pointer ${
                  saleKind === 'cash_sale' ? 'bg-ink text-white' : 'text-ink'
                }`}
              >
                {t('cash')}
              </button>
            </div>
          )}

          <div className="min-h-[56px] px-4 rounded-[12px] bg-white border-2 border-gold flex items-center justify-between">
            <span className="text-sm font-semibold text-text-muted">Amount</span>
            <span className="text-3xl font-bold font-money text-ink">
              {formatINR(rupeesToPaise(Number(amountStr || '0')))}
            </span>
          </div>

          {txSheetMode === 'payment' && aging.balancePaise > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setAmountStr(String(Math.round(aging.balancePaise / 100)))}
                className="text-xs font-bold text-green underline cursor-pointer"
              >
                Fill full balance ({formatINR(aging.balancePaise)})
              </button>
            </div>
          )}

          <NumberPad value={amountStr} onChange={setAmountStr} />

          {txSheetMode === 'sale' && (
            <input
              type="text"
              value={itemsInput}
              onChange={(e) => setItemsInput(e.target.value)}
              placeholder="Optional items (e.g. 2 kg atta, 1 Maggi)"
              className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-white border-2 border-mist text-ink"
            />
          )}

          <Button
            variant={txSheetMode === 'writeoff' ? 'destructive' : 'primary'}
            fullWidth
            disabled={Number(amountStr || '0') <= 0}
            onClick={handleSaveManualTx}
          >
            Confirm & Save {formatINR(rupeesToPaise(Number(amountStr || '0')))}
          </Button>
        </div>
      </ResponsiveSheet>

      {/* Edit Customer Sheet */}
      <ResponsiveSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`${t('edit')} ${customer.name}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Name *</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full min-h-[50px] px-3.5 rounded-[12px] bg-white border-2 border-mist text-ink"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Phone</label>
            <PhoneInput value={editPhone} onChange={setEditPhone} showVoiceButton={false} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Aliases (comma separated, e.g. हिन्दी / ಕನ್ನಡ script)
            </label>
            <input
              type="text"
              value={editAliases}
              onChange={(e) => setEditAliases(e.target.value)}
              className="w-full min-h-[50px] px-3.5 rounded-[12px] bg-white border-2 border-mist text-ink"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1.5">
              Reminder language
            </label>
            <div className="grid grid-cols-2 gap-2">
              <FilterChip active={editLang === 'hi'} onClick={() => setEditLang('hi')}>
                हिन्दी
              </FilterChip>
              <FilterChip active={editLang === 'kn'} onClick={() => setEditLang('kn')}>
                ಕನ್ನಡ
              </FilterChip>
            </div>
          </div>
          <Button type="submit" variant="primary" fullWidth>
            {t('save')}
          </Button>
        </form>
      </ResponsiveSheet>
    </div>
  );
}
