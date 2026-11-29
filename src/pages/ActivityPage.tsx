import React, { useMemo, useState } from 'react';
import { Clock, Download, RotateCcw } from 'lucide-react';
import { SearchInputWithMic } from '@/components/ui/Inputs';
import {
  Badge,
  Button,
  Card,
  EmptyStateCard,
  FilterChip,
} from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  exportEventsToCsv,
  formatItemsList,
  getAdjustmentDeltasByTarget,
  getLatestUndoableGroup,
  getReversedEventIds,
  startOfLocalDay,
} from '@/lib/ledgerEngine';
import { formatINR, rupeesToPaise } from '@/lib/money';
import { customerMatchesSearch } from '@/lib/transliterate';
import { useLedger } from '@/state/LedgerContext';
import type { LedgerEvent } from '@/types/ledger';

type TypeFilter = 'all' | 'sale' | 'payment' | 'adjustment' | 'reversal';
type DatePreset = 'today' | '7d' | '30d' | 'all';
const DAY_MS = 24 * 60 * 60 * 1000;

export function ActivityPage() {
  const {
    store,
    t,
    uiLanguage,
    voiceLocale,
    undoLatest,
    recordManualAdjustment,
    pushToast,
  } = useLedger();

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [customerIdFilter, setCustomerIdFilter] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [query, setQuery] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<LedgerEvent | null>(null);
  const [adjustInput, setAdjustInput] = useState('');

  const customerMap = useMemo(
    () => new Map(store.customers.map((c) => [c.id, c])),
    [store.customers],
  );
  const reversedIds = useMemo(() => getReversedEventIds(store.events), [store.events]);
  const adjMap = useMemo(
    () => getAdjustmentDeltasByTarget(store.events, reversedIds),
    [store.events, reversedIds],
  );
  const undoGroup = useMemo(() => getLatestUndoableGroup(store.events), [store.events]);
  const latestUndoableId = undoGroup[0]?.id;

  const localeTag =
    uiLanguage === 'kn' ? 'kn-IN' : uiLanguage === 'hi' ? 'hi-IN' : 'en-IN';

  const filteredEvents = useMemo(() => {
    const now = Date.now();
    const todayStart = startOfLocalDay(now);
    const minTs =
      datePreset === 'today'
        ? todayStart
        : datePreset === '7d'
          ? todayStart - 6 * DAY_MS
          : datePreset === '30d'
            ? todayStart - 29 * DAY_MS
            : 0;

    return [...store.events]
      .sort((a, b) => b.ts - a.ts)
      .filter((ev) => {
        if (typeFilter !== 'all' && ev.type !== typeFilter) return false;
        if (customerIdFilter !== 'all' && ev.customerId !== customerIdFilter) return false;
        if (minTs > 0 && ev.ts < minTs) return false;
        if (query.trim()) {
          const cust = ev.customerId ? customerMap.get(ev.customerId) : undefined;
          const custMatch = cust ? customerMatchesSearch(cust, query) : false;
          const itemMatch = formatItemsList(ev.items)
            .toLowerCase()
            .includes(query.trim().toLowerCase());
          if (!custMatch && !itemMatch) return false;
        }
        return true;
      });
  }, [store.events, typeFilter, customerIdFilter, datePreset, query, customerMap]);

  const handleExportCsv = () => {
    const csv = exportEventsToCsv(
      filteredEvents,
      store.customers,
      t('walkInCustomer'),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bol-khata-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ message: 'CSV downloaded', tone: 'success' });
  };

  const describeEvent = (ev: LedgerEvent) => {
    const itemsStr = formatItemsList(ev.items);
    if (ev.type === 'sale') {
      const prefix = ev.payment === 'cash' ? 'Cash sale' : 'Credit sale';
      return itemsStr ? `${prefix}: ${itemsStr}` : prefix;
    }
    if (ev.type === 'payment') return 'Payment received';
    if (ev.type === 'adjustment') return `Adjusted to ${formatINR(ev.amountPaise)}`;
    if (ev.type === 'reversal') return 'Reversal (Undo)';
    return 'Bad-debt write-off';
  };

  const linkedEvents = useMemo(() => {
    if (!selectedEvent) return [];
    return store.events.filter(
      (e) =>
        e.id === selectedEvent.targetEventId ||
        e.targetEventId === selectedEvent.id ||
        (selectedEvent.groupId && e.groupId === selectedEvent.groupId && e.id !== selectedEvent.id),
    );
  }, [selectedEvent, store.events]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">{t('tabActivity')}</h1>
        <Button
          variant="secondary"
          size="md"
          onClick={handleExportCsv}
          disabled={filteredEvents.length === 0}
        >
          <Download className="w-4 h-4" />
          <span>{t('exportCsv')}</span>
        </Button>
      </div>

      {/* Filters */}
      <div className="space-y-2.5">
        <SearchInputWithMic
          value={query}
          onChange={setQuery}
          placeholder="Search customer or item (e.g. atta, रमेश)..."
          locale={voiceLocale}
        />

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: t('filterAll') },
              { id: 'sale', label: t('filterSales') },
              { id: 'payment', label: t('filterPayments') },
              { id: 'adjustment', label: t('filterAdjustments') },
              { id: 'reversal', label: t('filterReversals') },
            ] as const
          ).map((f) => (
            <FilterChip
              key={f.id}
              active={typeFilter === f.id}
              onClick={() => setTypeFilter(f.id)}
            >
              {f.label}
            </FilterChip>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <select
            aria-label="Filter by customer"
            value={customerIdFilter}
            onChange={(e) => setCustomerIdFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-[12px] bg-white border border-mist text-sm font-semibold text-ink"
          >
            <option value="all">All customers</option>
            {store.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by date range"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            className="min-h-[44px] px-3 rounded-[12px] bg-white border border-mist text-sm font-semibold text-ink"
          >
            <option value="all">All dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>
      </div>

      {/* Event Feed */}
      {filteredEvents.length === 0 ? (
        <EmptyStateCard
          icon={<Clock className="w-6 h-6" />}
          title="No ledger events match these filters"
          actionLabel="Reset filters"
          onAction={() => {
            setTypeFilter('all');
            setCustomerIdFilter('all');
            setDatePreset('all');
            setQuery('');
          }}
        />
      ) : (
        <Card className="divide-y divide-mist p-0 overflow-hidden">
          {filteredEvents.map((ev) => {
            const cust = ev.customerId ? customerMap.get(ev.customerId) : undefined;
            const isReversed = reversedIds.has(ev.id);
            const isAdjusted = adjMap.has(ev.id);
            const isLatestUndoable = ev.id === latestUndoableId;

            const amountColor =
              ev.type === 'payment'
                ? 'text-green'
                : ev.type === 'writeoff'
                  ? 'text-chili'
                  : 'text-ink';

            return (
              <div
                key={ev.id}
                className="p-4 hover:bg-paper/60 transition-colors flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEvent(ev);
                    setAdjustInput(String(Math.round(ev.amountPaise / 100)));
                  }}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-bold text-base text-ink ${
                        isReversed ? 'line-through opacity-60' : ''
                      }`}
                    >
                      {cust?.name ?? t('walkInCustomer')}
                    </span>
                    {isReversed && <Badge variant="muted">{t('reversed')}</Badge>}
                    {isAdjusted && !isReversed && (
                      <Badge variant="new">{t('adjustment')}</Badge>
                    )}
                    <span className="text-xs text-text-muted">
                      {new Date(ev.ts).toLocaleString(localeTag, {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div
                    className={`text-sm text-text-muted mt-0.5 truncate ${
                      isReversed ? 'line-through opacity-60' : ''
                    }`}
                  >
                    {describeEvent(ev)}
                  </div>
                </button>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className={`font-bold font-money text-lg ${amountColor} ${
                      isReversed ? 'line-through opacity-50' : ''
                    }`}
                  >
                    {ev.deltaPaise > 0
                      ? `+${formatINR(ev.deltaPaise)}`
                      : ev.deltaPaise < 0
                        ? `-${formatINR(Math.abs(ev.deltaPaise))}`
                        : formatINR(ev.amountPaise)}
                  </span>

                  {isLatestUndoable && (
                    <button
                      type="button"
                      onClick={undoLatest}
                      className="min-h-[38px] px-3 rounded-full bg-paper-dark hover:bg-gold-soft border border-mist text-xs font-bold text-ink inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('undo')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* Event Detail Sheet */}
      <ResponsiveSheet
        open={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
        title="Ledger Entry Details"
      >
        {selectedEvent && (
          <div className="space-y-4">
            <div className="p-4 rounded-[16px] bg-white border border-mist space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-text-muted">
                  {selectedEvent.type} {selectedEvent.payment ? `(${selectedEvent.payment})` : ''}
                </span>
                <span className="text-xs text-text-muted font-mono">
                  {selectedEvent.id}
                </span>
              </div>
              <div className="text-3xl font-bold font-money text-ink">
                {formatINR(selectedEvent.amountPaise)}
              </div>
              <div className="text-sm text-ink">
                Customer:{' '}
                <strong>
                  {selectedEvent.customerId
                    ? (customerMap.get(selectedEvent.customerId)?.name ?? 'Unknown')
                    : t('walkInCustomer')}
                </strong>
              </div>
              <div className="text-sm text-text-muted">
                Recorded: {new Date(selectedEvent.ts).toLocaleString(localeTag)}
              </div>
              <div className="text-sm text-text-muted">
                Balance impact:{' '}
                <strong className="text-ink">
                  {selectedEvent.deltaPaise >= 0
                    ? `+${formatINR(selectedEvent.deltaPaise)}`
                    : `-${formatINR(Math.abs(selectedEvent.deltaPaise))}`}
                </strong>
              </div>
              {selectedEvent.items && selectedEvent.items.length > 0 && (
                <div className="text-sm text-ink pt-1">
                  Items: <strong>{formatItemsList(selectedEvent.items)}</strong>
                </div>
              )}
              {selectedEvent.spokenText && (
                <div className="text-xs italic text-text-muted pt-1 border-t border-mist">
                  Spoken text: “{selectedEvent.spokenText}”
                </div>
              )}
            </div>

            {/* Linked Events (original, adjustment, reversal, group) */}
            {linkedEvents.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                  Linked Ledger Events
                </h3>
                {linkedEvents.map((le) => (
                  <button
                    key={le.id}
                    type="button"
                    onClick={() => setSelectedEvent(le)}
                    className="w-full text-left p-3 rounded-[12px] bg-white border border-mist hover:border-gold flex items-center justify-between text-sm cursor-pointer"
                  >
                    <span>
                      <strong>{le.type}</strong> — {new Date(le.ts).toLocaleDateString(localeTag)}
                    </span>
                    <span className="font-bold font-money">{formatINR(le.amountPaise)}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Append-only Adjustment Form for active credit sales */}
            {selectedEvent.type === 'sale' &&
              selectedEvent.payment === 'credit' &&
              !reversedIds.has(selectedEvent.id) && (
                <div className="p-4 rounded-[16px] bg-paper-dark/60 border border-mist space-y-2.5">
                  <div className="text-sm font-bold text-ink">
                    Create Correction Adjustment (Append-only)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      value={adjustInput}
                      onChange={(e) => setAdjustInput(e.target.value)}
                      className="flex-1 min-h-[46px] px-3 rounded-[10px] bg-white border border-mist font-money font-bold text-ink"
                    />
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => {
                        const nextPaise = rupeesToPaise(Number(adjustInput || '0'));
                        if (nextPaise > 0) {
                          recordManualAdjustment(selectedEvent.id, nextPaise);
                          setSelectedEvent(null);
                        }
                      }}
                    >
                      Save Adjustment
                    </Button>
                  </div>
                </div>
              )}
          </div>
        )}
      </ResponsiveSheet>
    </div>
  );
}
