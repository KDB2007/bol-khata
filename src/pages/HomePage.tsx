import React, { useState } from 'react';
import {
  ArrowUpRight,
  BookOpenText,
  MessageCircle,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { DailySalesBarChart, StackedAgingBar } from '@/components/ui/Charts';
import {
  Badge,
  Button,
  Card,
  CustomerAvatar,
  EmptyStateCard,
  ValueHighlight,
} from '@/components/ui/Primitives';
import { EditPendingSheet } from '@/components/voice/EditPendingSheet';
import { UnderstandingCard } from '@/components/voice/UnderstandingCard';
import {
  fillTemplate,
  SPOKEN_TEMPLATES,
  TRY_SAYING_HOME,
} from '@/i18n/translations';
import {
  computeDailySeries,
  formatItemsList,
  getLatestUndoableGroup,
  getReversedEventIds,
} from '@/lib/ledgerEngine';
import { formatINR, formatSpokenRupees } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';

export function HomePage() {
  const {
    store,
    metrics,
    t,
    uiLanguage,
    voiceLocale,
    pendingAction,
    loadSampleData,
    undoLatest,
    runUtterance,
    speakArbitrary,
    setActiveReminderCustomerId,
  } = useLedger();

  const navigate = useNavigate();
  const [editPendingOpen, setEditPendingOpen] = useState(false);

  const isEmptyLedger = store.customers.length === 0 && store.events.length === 0;
  const localeTag =
    uiLanguage === 'kn' ? 'kn-IN' : uiLanguage === 'hi' ? 'hi-IN' : 'en-IN';

  const todayFormatted = new Date().toLocaleDateString(localeTag, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const dailyBriefSpoken = fillTemplate(SPOKEN_TEMPLATES[voiceLocale].daily_brief, {
    overdueCount: metrics.overdueCustomersCount,
    outstanding: formatSpokenRupees(metrics.totalOutstandingPaise),
    yesterday: formatSpokenRupees(metrics.yesterdayCollectionsPaise),
  });

  const dailyBriefDisplay =
    uiLanguage === 'en'
      ? `${metrics.overdueCustomersCount} customers to remind, ${formatINR(metrics.totalOutstandingPaise)} outstanding, ${formatINR(metrics.yesterdayCollectionsPaise)} collected yesterday.`
      : dailyBriefSpoken;

  // Who to remind (top 3 overdue)
  const whoToRemind = store.customers
    .map((c) => ({
      customer: c,
      aging: metrics.agingByCustomer.get(c.id)!,
    }))
    .filter((x) => x.aging && x.aging.overduePaise > 0)
    .sort((a, b) => b.aging.overduePaise - a.aging.overduePaise)
    .slice(0, 3);

  // Top 5 dues
  const topDues = store.customers
    .map((c) => ({
      customer: c,
      aging: metrics.agingByCustomer.get(c.id)!,
    }))
    .filter((x) => x.aging && x.aging.balancePaise > 0)
    .sort((a, b) => b.aging.balancePaise - a.aging.balancePaise)
    .slice(0, 5);
  const maxTopDue = topDues[0]?.aging.balancePaise ?? 1;

  // 7-day chart
  const series7d = computeDailySeries(store.events, 7, localeTag);

  // Recent 8 events
  const recentEvents = [...store.events].sort((a, b) => b.ts - a.ts).slice(0, 8);
  const reversedIds = getReversedEventIds(store.events);
  const undoableGroup = getLatestUndoableGroup(store.events);
  const newestUndoableId = undoableGroup[0]?.id;
  const customerMap = new Map(store.customers.map((c) => [c.id, c]));

  return (
    <div className="space-y-5">
      {/* 1. Greeting Row */}
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">
          {t('namaste')}
          {store.settings.ownerName ? `, ${store.settings.ownerName}` : ''}
        </h1>
        <span className="text-sm font-medium text-text-muted">{todayFormatted}</span>
      </div>

      {/* Empty State when ledger has zero customers and events */}
      {isEmptyLedger ? (
        <EmptyStateCard
          icon={<BookOpenText className="w-6 h-6" />}
          title={t('emptyLedgerTitle')}
          description="Speak a command using the mic button or load sample shop data to explore."
          actionLabel={t('addSampleData')}
          onAction={loadSampleData}
          secondaryActionLabel={t('addACustomer')}
          onSecondaryAction={() => navigate('/app/customers?add=1')}
        />
      ) : (
        <>
          {/* 2. Daily Brief Card */}
          <div className="rounded-[20px] bg-ink text-white p-4 sm:p-5 flex items-center justify-between gap-4 shadow-[var(--shadow-card)]">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-gold">
                {t('dailyBriefTitle')}
              </div>
              <p className="text-base sm:text-lg font-medium leading-snug">
                {dailyBriefDisplay}
              </p>
            </div>
            <Button
              variant="primary"
              size="md"
              onClick={() => speakArbitrary(dailyBriefSpoken)}
              className="shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{t('playBrief')}</span>
            </Button>
          </div>

          {/* Backup nudge (v1 parity): remind after 30 days without an export */}
          {(!store.settings.lastExportAt ||
            Date.now() - store.settings.lastExportAt > 30 * 24 * 60 * 60 * 1000) &&
            store.events.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('/app/settings')}
                className="w-full text-left px-4 py-3 rounded-[14px] bg-gold-soft/60 border border-gold/40 text-sm text-ink flex items-center justify-between gap-3 cursor-pointer"
              >
                <span>
                  Back up your ledger — data lives only in this browser.
                </span>
                <span className="font-bold shrink-0">Export →</span>
              </button>
            )}

          {/* 3. Pending Entry Card (shown inline on Home when awaiting confirmation) */}
          {pendingAction && (
            <div className="lg:hidden">
              <UnderstandingCard
                pending={pendingAction}
                onEditOpen={() => setEditPendingOpen(true)}
              />
              <EditPendingSheet
                open={editPendingOpen}
                onClose={() => setEditPendingOpen(false)}
                pending={pendingAction}
              />
            </div>
          )}

          {/* 4. KPI Grid (2 x 2) */}
          <div className="grid grid-cols-2 gap-3.5">
            <Card
              onClick={() => navigate('/app/customers?filter=dues')}
              className="space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-text-muted">
                <span>{t('totalOutstanding')}</span>
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-money text-ink">
                <ValueHighlight value={metrics.totalOutstandingPaise}>
                  {formatINR(metrics.totalOutstandingPaise)}
                </ValueHighlight>
              </div>
              <div className="text-xs text-text-muted">
                {t('fromNCustomers', { count: metrics.customersWithDuesCount })}
              </div>
            </Card>

            <Card
              onClick={() => navigate('/app/remind')}
              className="space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-chili">
                <span>{t('overdueTitle')}</span>
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-money text-chili">
                <ValueHighlight value={metrics.totalOverduePaise}>
                  {formatINR(metrics.totalOverduePaise)}
                </ValueHighlight>
              </div>
              <div className="text-xs text-text-muted">
                {t('nCustomers', { count: metrics.overdueCustomersCount })}
              </div>
            </Card>

            <Card className="space-y-1.5">
              <div className="text-xs font-semibold text-text-muted">
                {t('todaysSales')}
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-money text-ink">
                <ValueHighlight value={metrics.todaySalesPaise}>
                  {formatINR(metrics.todaySalesPaise)}
                </ValueHighlight>
              </div>
              <div className="text-xs text-text-muted">
                {t('credit')}: {formatINR(metrics.todayCreditSalesPaise)} • {t('cash')}:{' '}
                {formatINR(metrics.todayCashSalesPaise)}
              </div>
            </Card>

            <Card className="space-y-1.5">
              <div className="text-xs font-semibold text-green">
                {t('todaysCollections')}
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-money text-green">
                <ValueHighlight value={metrics.todayCollectionsPaise}>
                  {formatINR(metrics.todayCollectionsPaise)}
                </ValueHighlight>
              </div>
              <div className="text-xs text-text-muted">
                {t('nPayments', { count: metrics.todayCollectionsCount })}
              </div>
            </Card>
          </div>

          {/* 11. Advance Note (when any customer has negative balance) */}
          {metrics.totalAdvancePaise > 0 && (
            <div className="px-4 py-3 rounded-[16px] bg-green-soft border border-green/30 text-sm font-semibold text-green flex items-center justify-between">
              <span>
                {t('advanceHeldNote', {
                  amount: formatINR(metrics.totalAdvancePaise),
                  count: metrics.advanceCustomersCount,
                })}
              </span>
              <button
                type="button"
                onClick={() => navigate('/app/customers?filter=advance')}
                className="underline text-xs font-bold cursor-pointer"
              >
                View
              </button>
            </div>
          )}

          {/* 5. Who to Remind + 6. Top Dues (2-col on desktop) */}
          <div className="grid md:grid-cols-2 gap-4">
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-ink">{t('whoToRemind')}</h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/remind')}
                  className="text-sm font-bold text-ink underline cursor-pointer"
                >
                  {t('seeAll')}
                </button>
              </div>

              {whoToRemind.length === 0 ? (
                <p className="text-sm text-text-muted py-4 text-center">
                  {t('noOneOverdue')}
                </p>
              ) : (
                <div className="divide-y divide-mist">
                  {whoToRemind.map(({ customer, aging }) => (
                    <div
                      key={customer.id}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => navigate(`/app/customers/${customer.id}`)}
                        className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                      >
                        <CustomerAvatar name={customer.name} size="sm" />
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-ink truncate">
                            {customer.name}
                          </div>
                          <div className="text-xs text-chili font-medium">
                            {aging.oldestOverdueDays} days overdue
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold font-money text-base text-chili">
                          <ValueHighlight value={aging.overduePaise}>
                            {formatINR(aging.overduePaise)}
                          </ValueHighlight>
                        </span>
                        <button
                          type="button"
                          aria-label={`Prepare WhatsApp reminder for ${customer.name}`}
                          onClick={() => setActiveReminderCustomerId(customer.id)}
                          className="w-11 h-11 rounded-full bg-green-soft text-green hover:bg-green hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <MessageCircle className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* 6. Top Dues */}
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-ink">{t('topDues')}</h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/customers')}
                  className="text-sm font-bold text-ink underline cursor-pointer"
                >
                  {t('seeAll')}
                </button>
              </div>

              {topDues.length === 0 ? (
                <p className="text-sm text-text-muted py-4 text-center">
                  No outstanding balances right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {topDues.map(({ customer, aging }) => {
                    const pct = Math.max(8, Math.round((aging.balancePaise / maxTopDue) * 100));
                    return (
                      <button
                        key={customer.id}
                        type="button"
                        onClick={() => navigate(`/app/customers/${customer.id}`)}
                        className="w-full text-left space-y-1 cursor-pointer group"
                      >
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-bold text-ink group-hover:underline inline-flex items-center gap-2">
                            {customer.name}
                            {aging.overduePaise > 0 && (
                              <Badge variant="overdue">{t('overdue')}</Badge>
                            )}
                          </span>
                          <span className="font-bold font-money text-ink">
                            <ValueHighlight value={aging.balancePaise}>
                              {formatINR(aging.balancePaise)}
                            </ValueHighlight>
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-paper-dark overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${
                              aging.overduePaise > 0 ? 'bg-chili' : 'bg-gold'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* 7. Dues by Age + 8. Last 7 Days */}
          <div className="grid md:grid-cols-2 gap-4">
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-ink">{t('duesByAge')}</h2>
                <ArrowUpRight className="w-4 h-4 text-text-muted" />
              </div>
              <StackedAgingBar
                bucket0to30Paise={metrics.aging0to30Paise}
                bucket31to60Paise={metrics.aging31to60Paise}
                bucket61PlusPaise={metrics.aging61PlusPaise}
                onClick={() => navigate('/app/customers?filter=overdue')}
              />
            </Card>

            <Card className="space-y-3">
              <h2 className="text-lg font-bold text-ink">{t('last7Days')}</h2>
              <DailySalesBarChart
                points={series7d}
                salesLabel={t('filterSales')}
                collectionsLabel={t('filterPayments')}
              />
            </Card>
          </div>

          {/* 9. Recent Activity */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{t('recentActivity')}</h2>
              <button
                type="button"
                onClick={() => navigate('/app/activity')}
                className="text-sm font-bold text-ink underline cursor-pointer"
              >
                {t('seeAll')}
              </button>
            </div>

            <div className="divide-y divide-mist">
              {recentEvents.map((ev) => {
                const cust = ev.customerId ? customerMap.get(ev.customerId) : undefined;
                const isReversed = reversedIds.has(ev.id);
                const isUndoableHead = ev.id === newestUndoableId;
                const itemsText = formatItemsList(ev.items);

                const typeLabel =
                  ev.type === 'sale'
                    ? ev.payment === 'cash'
                      ? `${t('cash')} sale`
                      : `${t('credit')} sale`
                    : ev.type === 'payment'
                      ? t('payment')
                      : ev.type === 'reversal'
                        ? t('reversed')
                        : ev.type === 'adjustment'
                          ? t('adjustment')
                          : t('writeoff');

                const amountColor =
                  ev.type === 'payment'
                    ? 'text-green'
                    : ev.type === 'writeoff'
                      ? 'text-chili'
                      : 'text-ink';

                return (
                  <div
                    key={ev.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-bold text-sm text-ink ${
                            isReversed ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {cust?.name ?? t('walkInCustomer')}
                        </span>
                        <span className="text-xs text-text-muted">
                          {new Date(ev.ts).toLocaleTimeString(localeTag, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {isReversed && <Badge variant="muted">{t('reversed')}</Badge>}
                      </div>
                      <div
                        className={`text-xs text-text-muted truncate ${
                          isReversed ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {typeLabel}
                        {itemsText ? `: ${itemsText}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`font-bold font-money text-base ${amountColor} ${
                          isReversed ? 'line-through opacity-50' : ''
                        }`}
                      >
                        {ev.type === 'payment'
                          ? `-${formatINR(ev.amountPaise)}`
                          : ev.type === 'sale' && ev.payment === 'credit'
                            ? `+${formatINR(ev.amountPaise)}`
                            : formatINR(ev.amountPaise)}
                      </span>

                      {isUndoableHead && (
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
            </div>
          </Card>
        </>
      )}

      {/* 10. Try Saying Card */}
      <Card className="space-y-3 bg-gold-soft/35 border-gold/40">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-gold" />
          <h2 className="text-lg font-bold text-ink">{t('trySaying')}</h2>
        </div>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {TRY_SAYING_HOME[uiLanguage].map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => runUtterance(item.utterance, { simulated: true })}
              className="text-left p-3.5 rounded-[16px] bg-white border border-mist hover:border-gold shadow-2xs transition-all cursor-pointer space-y-1"
            >
              <div className="text-sm font-bold text-ink">“{item.utterance}”</div>
              <div className="text-xs text-text-muted">{item.description}</div>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
