import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, CheckCircle2, MessageCircle, ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CustomerAvatar,
  EmptyStateCard,
  FilterChip,
  ValueHighlight,
} from '@/components/ui/Primitives';
import { ReminderDraftSheet } from '@/components/voice/ReminderDraftSheet';
import { getLatestReminderByCustomer } from '@/lib/ledgerEngine';
import { formatINR } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';
import type { Customer } from '@/types/ledger';

const DAY_MS = 24 * 60 * 60 * 1000;

export function RemindPage() {
  const { store, metrics, t, startReminderQueue, clearStartReminderQueue } = useLedger();
  const [sortBy, setSortBy] = useState<'amount' | 'age'>('amount');
  const [draftCustomer, setDraftCustomer] = useState<Customer | null>(null);
  const [remindAllIdx, setRemindAllIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!startReminderQueue) return;
    setRemindAllIdx(0);
    clearStartReminderQueue();
  }, [startReminderQueue, clearStartReminderQueue]);

  const latestReminders = useMemo(
    () => getLatestReminderByCustomer(store.reminderLogs),
    [store.reminderLogs],
  );

  const overdueRows = useMemo(() => {
    return store.customers
      .map((customer) => ({
        customer,
        aging: metrics.agingByCustomer.get(customer.id)!,
        lastReminder: latestReminders.get(customer.id),
      }))
      .filter((r) => r.aging && r.aging.overduePaise > 0)
      .sort((a, b) =>
        sortBy === 'amount'
          ? b.aging.overduePaise - a.aging.overduePaise
          : b.aging.oldestOverdueDays - a.aging.oldestOverdueDays,
      );
  }, [store.customers, metrics.agingByCustomer, latestReminders, sortBy]);

  const formatReminderRelative = (ts: number) => {
    const diffMs = Date.now() - ts;
    if (diffMs < 2 * 60 * 1000) return 'Reminded just now';
    const mins = Math.floor(diffMs / 60000);
    if (mins < 60) return `Reminded ${mins}m ago`;
    const days = Math.floor(diffMs / DAY_MS);
    if (days === 0) return 'Reminded today';
    return `Reminded ${days} days ago`;
  };

  const activeQueueCustomer =
    remindAllIdx !== null ? overdueRows[remindAllIdx]?.customer ?? null : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">{t('tabRemind')}</h1>
        {overdueRows.length > 1 && (
          <Button
            variant="primary"
            size="md"
            onClick={() => setRemindAllIdx(0)}
          >
            <BellRing className="w-4 h-4" />
            <span>
              {t('remindAll')} ({overdueRows.length})
            </span>
          </Button>
        )}
      </div>

      {/* One-line consent note */}
      <div className="p-3.5 rounded-[16px] bg-white border border-mist flex items-start gap-2.5 text-sm text-text-muted">
        <ShieldCheck className="w-5 h-5 text-green shrink-0 mt-0.5" />
        <span>{t('remindConsent')}</span>
      </div>

      {overdueRows.length > 0 && (
        <div className="flex items-center gap-2">
          <FilterChip active={sortBy === 'amount'} onClick={() => setSortBy('amount')}>
            Largest overdue
          </FilterChip>
          <FilterChip active={sortBy === 'age'} onClick={() => setSortBy('age')}>
            Oldest unpaid
          </FilterChip>
        </div>
      )}

      {overdueRows.length === 0 ? (
        <EmptyStateCard
          icon={<CheckCircle2 className="w-6 h-6 text-green" />}
          title={t('noOneOverdue')}
          description="Unpaid credit older than 30 days appears here automatically."
        />
      ) : (
        <div className="space-y-2.5">
          {overdueRows.map(({ customer, aging, lastReminder }) => (
            <Card
              key={customer.id}
              onClick={() => setDraftCustomer(customer)}
              className="flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <CustomerAvatar name={customer.name} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-base text-ink">{customer.name}</span>
                    <Badge variant="overdue">{aging.oldestOverdueDays}d old</Badge>
                  </div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {lastReminder
                      ? formatReminderRelative(lastReminder.ts)
                      : `Preferred: ${customer.language === 'kn' ? 'ಕನ್ನಡ' : 'हिन्दी'}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div className="text-xl font-bold font-money text-chili">
                    <ValueHighlight value={aging.overduePaise}>
                      {formatINR(aging.overduePaise)}
                    </ValueHighlight>
                  </div>
                  <div className="text-xs text-text-muted">
                    Total due {formatINR(aging.balancePaise)}
                  </div>
                </div>
                <span className="w-11 h-11 rounded-full bg-green-soft text-green flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Single customer draft sheet */}
      <ReminderDraftSheet
        customer={draftCustomer}
        open={draftCustomer !== null}
        onClose={() => setDraftCustomer(null)}
      />

      {/* Remind All step-through wizard */}
      <ReminderDraftSheet
        customer={activeQueueCustomer}
        open={activeQueueCustomer !== null}
        onClose={() => setRemindAllIdx(null)}
        queueStatus={
          remindAllIdx !== null
            ? { index: remindAllIdx, total: overdueRows.length }
            : undefined
        }
        onNextInQueue={() => {
          if (remindAllIdx === null) return;
          if (remindAllIdx + 1 < overdueRows.length) {
            setRemindAllIdx(remindAllIdx + 1);
          } else {
            setRemindAllIdx(null);
          }
        }}
      />
    </div>
  );
}
