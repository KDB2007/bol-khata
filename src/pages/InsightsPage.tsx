import React, { useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router';
import { DailySalesBarChart } from '@/components/ui/Charts';
import { Card, FilterChip } from '@/components/ui/Primitives';
import { computeDailySeries } from '@/lib/ledgerEngine';
import { formatINR } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';

export function InsightsPage() {
  const { store, metrics, t, uiLanguage } = useLedger();
  const navigate = useNavigate();
  const [daysWindow, setDaysWindow] = useState<7 | 30>(7);
  const [agingSort, setAgingSort] = useState<'total' | 'overdue' | 'name'>('overdue');

  const localeTag =
    uiLanguage === 'kn' ? 'kn-IN' : uiLanguage === 'hi' ? 'hi-IN' : 'en-IN';

  const series = useMemo(
    () => computeDailySeries(store.events, daysWindow, localeTag),
    [store.events, daysWindow, localeTag],
  );

  const customerRows = useMemo(() => {
    return store.customers
      .map((customer) => ({
        customer,
        aging: metrics.agingByCustomer.get(customer.id)!,
      }))
      .filter((r) => r.aging)
      .sort((a, b) => {
        if (agingSort === 'overdue') return b.aging.overduePaise - a.aging.overduePaise;
        if (agingSort === 'total') return b.aging.balancePaise - a.aging.balancePaise;
        return a.customer.name.localeCompare(b.customer.name);
      });
  }, [store.customers, metrics.agingByCustomer, agingSort]);

  const topByCredit = useMemo(() => {
    return [...customerRows]
      .sort((a, b) => b.aging.totalCreditExtendedPaise - a.aging.totalCreditExtendedPaise)
      .slice(0, 5);
  }, [customerRows]);

  const topItems = useMemo(() => {
    const counts = new Map<string, { qty: number; amountPaise: number }>();
    for (const ev of store.events) {
      if (ev.type !== 'sale' || !ev.items) continue;
      for (const item of ev.items) {
        const key = item.name.trim().toLowerCase();
        if (!key) continue;
        const entry = counts.get(key) ?? { qty: 0, amountPaise: 0 };
        entry.qty += item.qty ?? 1;
        entry.amountPaise += Math.round(ev.amountPaise / ev.items.length);
        counts.set(key, entry);
      }
    }
    return [...counts.entries()]
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8);
  }, [store.events]);

  const slowestPayers = useMemo(() => {
    return customerRows
      .filter((r) => r.aging.avgRepaymentDays !== null || r.aging.oldestOverdueDays > 0)
      .map((r) => ({
        customer: r.customer,
        days: r.aging.avgRepaymentDays ?? r.aging.oldestOverdueDays,
        isSettledAvg: r.aging.avgRepaymentDays !== null,
      }))
      .sort((a, b) => b.days - a.days)
      .slice(0, 5);
  }, [customerRows]);

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => navigate('/app/more')}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-text-muted hover:text-ink cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('tabMore')}
      </button>

      <h1 className="text-2xl sm:text-3xl font-bold text-ink">{t('insights')}</h1>

      {/* 7 / 30 Day Sales & Collections Chart */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-bold text-ink">Sales & Collections</h2>
          <div className="flex gap-1.5">
            <FilterChip active={daysWindow === 7} onClick={() => setDaysWindow(7)}>
              7 days
            </FilterChip>
            <FilterChip active={daysWindow === 30} onClick={() => setDaysWindow(30)}>
              30 days
            </FilterChip>
          </div>
        </div>
        <DailySalesBarChart
          points={series}
          salesLabel={t('filterSales')}
          collectionsLabel={t('filterPayments')}
        />
      </Card>

      {/* Item frequency (v1 parity) */}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Most Sold Items</h2>
        {topItems.length === 0 ? (
          <p className="text-sm text-text-muted">No items recorded yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {topItems.map((item) => (
              <div
                key={item.name}
                className="px-3 py-2 rounded-[12px] bg-paper border border-mist text-sm"
              >
                <span className="font-bold text-ink capitalize">{item.name}</span>
                <span className="text-text-muted"> · {item.qty} sold · {formatINR(item.amountPaise)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Per-Customer Aging Table */}
      <Card className="space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-bold text-ink">Aging Report per Customer</h2>
          <select
            value={agingSort}
            onChange={(e) => setAgingSort(e.target.value as 'total' | 'overdue' | 'name')}
            className="min-h-[40px] px-3 rounded-[10px] bg-paper border border-mist text-xs font-bold text-ink"
          >
            <option value="overdue">Sort: Overdue</option>
            <option value="total">Sort: Total Balance</option>
            <option value="name">Sort: Name</option>
          </select>
        </div>

        <table className="w-full text-left text-sm border-collapse min-w-[460px]">
          <thead>
            <tr className="border-b border-mist text-xs uppercase text-text-muted">
              <th className="py-2 pr-2">Customer</th>
              <th className="py-2 px-2 text-right">0–30d</th>
              <th className="py-2 px-2 text-right">31–60d</th>
              <th className="py-2 px-2 text-right">61+d</th>
              <th className="py-2 pl-2 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {customerRows.map(({ customer, aging }) => (
              <tr
                key={customer.id}
                onClick={() => navigate(`/app/customers/${customer.id}`)}
                className="hover:bg-paper cursor-pointer"
              >
                <td className="py-2.5 pr-2 font-bold text-ink">{customer.name}</td>
                <td className="py-2.5 px-2 text-right font-money">
                  {formatINR(aging.bucket0to30Paise)}
                </td>
                <td className="py-2.5 px-2 text-right font-money text-ink">
                  {formatINR(aging.bucket31to60Paise)}
                </td>
                <td className="py-2.5 px-2 text-right font-money text-chili">
                  {formatINR(aging.bucket61PlusPaise)}
                </td>
                <td className="py-2.5 pl-2 text-right font-bold font-money text-ink">
                  {aging.balancePaise < 0
                    ? `Adv ${formatINR(Math.abs(aging.balancePaise))}`
                    : formatINR(aging.balancePaise)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Top Customers by Credit & Slowest Payers */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="space-y-3">
          <h2 className="text-lg font-bold text-ink">Top Customers by Credit</h2>
          <div className="divide-y divide-mist">
            {topByCredit.map(({ customer, aging }) => (
              <div
                key={customer.id}
                className="py-2.5 flex items-center justify-between text-sm"
              >
                <span className="font-bold text-ink">{customer.name}</span>
                <span className="font-bold font-money text-ink">
                  {formatINR(aging.totalCreditExtendedPaise)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold text-ink">Slowest Payers</h2>
          {slowestPayers.length === 0 ? (
            <p className="text-sm text-text-muted">Not enough payment history yet.</p>
          ) : (
            <div className="divide-y divide-mist">
              {slowestPayers.map((item) => (
                <div
                  key={item.customer.id}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-bold text-ink">{item.customer.name}</span>
                    <span className="text-xs text-text-muted ml-2">
                      {item.isSettledAvg ? '(avg repay)' : '(unpaid age)'}
                    </span>
                  </div>
                  <span className="font-bold font-money text-chili">
                    {item.days} days
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
