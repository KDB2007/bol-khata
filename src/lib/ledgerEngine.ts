import type {
  Customer,
  CustomerAging,
  LedgerEvent,
  PersistedStoreV1,
  ReminderLog,
  VoiceLocale,
} from '@/types/ledger';
import { formatINR } from './money';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfLocalWeekMonday(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 Sunday .. 6 Saturday
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.getTime();
}

/**
 * Set of event IDs that have been reversed by a reversal event.
 */
export function getReversedEventIds(events: LedgerEvent[]): Set<string> {
  const reversed = new Set<string>();
  for (const ev of events) {
    if (ev.type === 'reversal' && ev.targetEventId) {
      reversed.add(ev.targetEventId);
    }
  }
  return reversed;
}

/**
 * Map of original credit sale event ID -> sum of non-reversed adjustment deltas.
 */
export function getAdjustmentDeltasByTarget(
  events: LedgerEvent[],
  reversedIds: Set<string>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const ev of events) {
    if (ev.type === 'adjustment' && ev.targetEventId && !reversedIds.has(ev.id)) {
      map.set(ev.targetEventId, (map.get(ev.targetEventId) ?? 0) + ev.deltaPaise);
    }
  }
  return map;
}

/**
 * Effective delta of a single event right now (accounting for adjustments if it's a credit sale).
 */
export function getEffectiveEventDelta(
  target: LedgerEvent,
  events: LedgerEvent[],
): number {
  const reversedIds = getReversedEventIds(events);
  if (target.type === 'sale' && target.payment === 'credit') {
    const adjMap = getAdjustmentDeltasByTarget(events, reversedIds);
    return target.deltaPaise + (adjMap.get(target.id) ?? 0);
  }
  return target.deltaPaise;
}

/**
 * Returns the latest undoable event(s). If the newest undoable event belongs to a groupId
 * (e.g. part-payment sale + payment), returns all non-reversed events in that group.
 */
export function getLatestUndoableGroup(events: LedgerEvent[]): LedgerEvent[] {
  const reversedIds = getReversedEventIds(events);
  const sortedDesc = [...events].sort((a, b) => b.ts - a.ts);

  for (const ev of sortedDesc) {
    if (ev.type === 'reversal') continue;
    if (reversedIds.has(ev.id)) continue;
    if (ev.type === 'sale' || ev.type === 'payment' || ev.type === 'adjustment' || ev.type === 'writeoff') {
      if (ev.groupId) {
        return events.filter(
          (item) => item.groupId === ev.groupId && item.type !== 'reversal' && !reversedIds.has(item.id),
        );
      }
      return [ev];
    }
  }
  return [];
}

/**
 * Computes customer balance, FIFO aging buckets (0-30, 31-60, 61+ days), overdue (>30 days),
 * and repayment speed metrics.
 */
export function computeCustomerAging(
  customerId: string,
  events: LedgerEvent[],
  nowTs: number = Date.now(),
): CustomerAging {
  const customerEvents = events
    .filter((e) => e.customerId === customerId)
    .sort((a, b) => a.ts - b.ts);

  const reversedIds = getReversedEventIds(customerEvents);
  const adjMap = getAdjustmentDeltasByTarget(customerEvents, reversedIds);

  // 1. Exact ledger balance = sum of all deltaPaise for this customer
  let balancePaise = 0;
  let lastActivityTs: number | undefined;
  let lastPaymentTs: number | undefined;
  let lastPaymentPaise: number | undefined;

  for (const ev of customerEvents) {
    balancePaise += ev.deltaPaise;
    if (!lastActivityTs || ev.ts > lastActivityTs) {
      lastActivityTs = ev.ts;
    }
    if (ev.type === 'payment' && !reversedIds.has(ev.id)) {
      lastPaymentTs = ev.ts;
      lastPaymentPaise = ev.amountPaise;
    }
  }

  // 2. Collect non-reversed credit sales (oldest first) with their effective adjusted amount
  interface CreditSlice {
    ts: number;
    initialPaise: number;
    remainingPaise: number;
  }

  const creditSlices: CreditSlice[] = [];
  let totalCreditExtendedPaise = 0;
  let creditSaleCount = 0;

  for (const ev of customerEvents) {
    if (ev.type === 'sale' && ev.payment === 'credit' && !reversedIds.has(ev.id)) {
      const effective = Math.max(0, ev.deltaPaise + (adjMap.get(ev.id) ?? 0));
      if (effective > 0) {
        creditSlices.push({
          ts: ev.ts,
          initialPaise: effective,
          remainingPaise: effective,
        });
        totalCreditExtendedPaise += effective;
        creditSaleCount += 1;
      }
    }
  }

  // 3. Collect all non-reversed payments and write-offs to apply FIFO against oldest credit first
  // Also estimate average days to repay settled slices.
  let weightedRepaidDays = 0;
  let totalRepaidWeight = 0;
  let sliceCursor = 0;

  for (const ev of customerEvents) {
    if ((ev.type === 'payment' || ev.type === 'writeoff') && !reversedIds.has(ev.id)) {
      let pool = ev.amountPaise;
      while (pool > 0 && sliceCursor < creditSlices.length) {
        const slice = creditSlices[sliceCursor];
        const applied = Math.min(pool, slice.remainingPaise);
        if (applied > 0 && ev.type === 'payment') {
          const daysTaken = Math.max(0, (ev.ts - slice.ts) / MS_PER_DAY);
          weightedRepaidDays += daysTaken * applied;
          totalRepaidWeight += applied;
        }
        slice.remainingPaise -= applied;
        pool -= applied;
        if (slice.remainingPaise <= 0) {
          sliceCursor += 1;
        }
      }
    }
  }

  let bucket0to30Paise = 0;
  let bucket31to60Paise = 0;
  let bucket61PlusPaise = 0;
  let oldestOverdueDays = 0;

  if (balancePaise > 0) {
    for (const slice of creditSlices) {
      if (slice.remainingPaise <= 0) continue;
      const ageDays = Math.floor(Math.max(0, nowTs - slice.ts) / MS_PER_DAY);
      if (ageDays <= 30) {
        bucket0to30Paise += slice.remainingPaise;
      } else if (ageDays <= 60) {
        bucket31to60Paise += slice.remainingPaise;
        oldestOverdueDays = Math.max(oldestOverdueDays, ageDays);
      } else {
        bucket61PlusPaise += slice.remainingPaise;
        oldestOverdueDays = Math.max(oldestOverdueDays, ageDays);
      }
    }
  }

  const overduePaise = balancePaise > 0 ? bucket31to60Paise + bucket61PlusPaise : 0;
  const advancePaise = balancePaise < 0 ? Math.abs(balancePaise) : 0;
  const avgCreditSalePaise =
    creditSaleCount > 0 ? Math.round(totalCreditExtendedPaise / creditSaleCount) : 0;
  const avgRepaymentDays =
    totalRepaidWeight > 0 ? Math.round(weightedRepaidDays / totalRepaidWeight) : null;

  return {
    customerId,
    balancePaise,
    advancePaise,
    bucket0to30Paise,
    bucket31to60Paise,
    bucket61PlusPaise,
    overduePaise,
    oldestOverdueDays,
    lastActivityTs,
    lastPaymentTs,
    lastPaymentPaise,
    totalCreditExtendedPaise,
    creditSaleCount,
    avgCreditSalePaise,
    avgRepaymentDays,
  };
}

export interface DashboardMetrics {
  totalOutstandingPaise: number;
  customersWithDuesCount: number;
  totalOverduePaise: number;
  overdueCustomersCount: number;
  totalAdvancePaise: number;
  advanceCustomersCount: number;
  todaySalesPaise: number;
  todayCreditSalesPaise: number;
  todayCashSalesPaise: number;
  todayCollectionsPaise: number;
  todayCollectionsCount: number;
  yesterdayCollectionsPaise: number;
  aging0to30Paise: number;
  aging31to60Paise: number;
  aging61PlusPaise: number;
  agingByCustomer: Map<string, CustomerAging>;
}

export function computeDashboardMetrics(
  customers: Customer[],
  events: LedgerEvent[],
  nowTs: number = Date.now(),
): DashboardMetrics {
  const agingByCustomer = new Map<string, CustomerAging>();

  let totalOutstandingPaise = 0;
  let customersWithDuesCount = 0;
  let totalOverduePaise = 0;
  let overdueCustomersCount = 0;
  let totalAdvancePaise = 0;
  let advanceCustomersCount = 0;
  let aging0to30Paise = 0;
  let aging31to60Paise = 0;
  let aging61PlusPaise = 0;

  for (const customer of customers) {
    const aging = computeCustomerAging(customer.id, events, nowTs);
    agingByCustomer.set(customer.id, aging);

    if (aging.balancePaise > 0) {
      totalOutstandingPaise += aging.balancePaise;
      customersWithDuesCount += 1;
      aging0to30Paise += aging.bucket0to30Paise;
      aging31to60Paise += aging.bucket31to60Paise;
      aging61PlusPaise += aging.bucket61PlusPaise;
    }
    if (aging.overduePaise > 0) {
      totalOverduePaise += aging.overduePaise;
      overdueCustomersCount += 1;
    }
    if (aging.advancePaise > 0) {
      totalAdvancePaise += aging.advancePaise;
      advanceCustomersCount += 1;
    }
  }

  const reversedIds = getReversedEventIds(events);
  const adjMap = getAdjustmentDeltasByTarget(events, reversedIds);
  const todayStart = startOfLocalDay(nowTs);
  const yesterdayStart = todayStart - MS_PER_DAY;

  let todayCreditSalesPaise = 0;
  let todayCashSalesPaise = 0;
  let todayCollectionsPaise = 0;
  let todayCollectionsCount = 0;
  let yesterdayCollectionsPaise = 0;

  for (const ev of events) {
    if (reversedIds.has(ev.id)) continue;
    if (ev.ts >= todayStart) {
      if (ev.type === 'sale') {
        if (ev.payment === 'credit') {
          const eff = Math.max(0, ev.amountPaise + (adjMap.get(ev.id) ?? 0));
          todayCreditSalesPaise += eff;
        } else {
          todayCashSalesPaise += ev.amountPaise;
        }
      } else if (ev.type === 'payment') {
        todayCollectionsPaise += ev.amountPaise;
        todayCollectionsCount += 1;
      }
    } else if (ev.ts >= yesterdayStart && ev.ts < todayStart) {
      if (ev.type === 'payment') {
        yesterdayCollectionsPaise += ev.amountPaise;
      }
    }
  }

  return {
    totalOutstandingPaise,
    customersWithDuesCount,
    totalOverduePaise,
    overdueCustomersCount,
    totalAdvancePaise,
    advanceCustomersCount,
    todaySalesPaise: todayCreditSalesPaise + todayCashSalesPaise,
    todayCreditSalesPaise,
    todayCashSalesPaise,
    todayCollectionsPaise,
    todayCollectionsCount,
    yesterdayCollectionsPaise,
    aging0to30Paise,
    aging31to60Paise,
    aging61PlusPaise,
    agingByCustomer,
  };
}

/** v1 parity: sales, collections and outstanding for a named period. */
export function periodTotals(
  period: 'today' | 'yesterday' | 'this_week' | 'this_month',
  events: LedgerEvent[],
  nowTs: number = Date.now(),
): { salesPaise: number; collectionsPaise: number } {
  let from: number;
  const to = startOfLocalDay(nowTs) + 24 * 60 * 60 * 1000;
  if (period === 'yesterday') {
    from = startOfLocalDay(nowTs) - 24 * 60 * 60 * 1000;
  } else if (period === 'this_week') {
    from = startOfLocalWeekMonday(nowTs);
  } else if (period === 'this_month') {
    const d = new Date(nowTs);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    from = d.getTime();
  } else {
    from = startOfLocalDay(nowTs);
  }
  const reversed = getReversedEventIds(events);
  let salesPaise = 0;
  let collectionsPaise = 0;
  for (const ev of events) {
    if (reversed.has(ev.id) || ev.ts < from || ev.ts >= to) continue;
    if (ev.type === 'sale') salesPaise += ev.deltaPaise;
    if (ev.type === 'payment') collectionsPaise += -ev.deltaPaise;
  }
  return { salesPaise, collectionsPaise };
}

export const PERIOD_LABELS: Record<'today' | 'yesterday' | 'this_week' | 'this_month', Record<VoiceLocale, string>> = {
  today: { hi: 'आज', kn: 'ಇಂದು' },
  yesterday: { hi: 'कल', kn: 'ನಿನ್ನೆ' },
  this_week: { hi: 'इस सप्ताह', kn: 'ಈ ವಾರ' },
  this_month: { hi: 'इस महीने', kn: 'ಈ ತಿಂಗಳು' },
};

export interface DailyBarPoint {
  dayStartTs: number;
  label: string;
  salesPaise: number;
  collectionsPaise: number;
}

export function computeDailySeries(
  events: LedgerEvent[],
  days: number,
  locale: string = 'en-IN',
  nowTs: number = Date.now(),
): DailyBarPoint[] {
  const reversedIds = getReversedEventIds(events);
  const adjMap = getAdjustmentDeltasByTarget(events, reversedIds);
  const todayStart = startOfLocalDay(nowTs);
  const points: DailyBarPoint[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const dayStart = todayStart - i * MS_PER_DAY;
    const dayEnd = dayStart + MS_PER_DAY;
    let salesPaise = 0;
    let collectionsPaise = 0;

    for (const ev of events) {
      if (reversedIds.has(ev.id)) continue;
      if (ev.ts < dayStart || ev.ts >= dayEnd) continue;
      if (ev.type === 'sale') {
        if (ev.payment === 'credit') {
          salesPaise += Math.max(0, ev.amountPaise + (adjMap.get(ev.id) ?? 0));
        } else {
          salesPaise += ev.amountPaise;
        }
      } else if (ev.type === 'payment') {
        collectionsPaise += ev.amountPaise;
      }
    }

    const d = new Date(dayStart);
    const label =
      days <= 7
        ? d.toLocaleDateString(locale, { weekday: 'short' })
        : d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });

    points.push({
      dayStartTs: dayStart,
      label,
      salesPaise,
      collectionsPaise,
    });
  }
  return points;
}

export function getLatestReminderByCustomer(
  reminderLogs: ReminderLog[],
): Map<string, ReminderLog> {
  const map = new Map<string, ReminderLog>();
  for (const log of reminderLogs) {
    const prev = map.get(log.customerId);
    if (!prev || log.ts > prev.ts) {
      map.set(log.customerId, log);
    }
  }
  return map;
}

export function formatItemsList(items?: LedgerEvent['items']): string {
  if (!items || items.length === 0) return '';
  return items
    .map((it) => {
      const parts: string[] = [];
      if (it.qty !== undefined) parts.push(String(it.qty));
      if (it.unit) parts.push(it.unit);
      parts.push(it.name);
      return parts.join(' ');
    })
    .join(', ');
}

export function exportEventsToCsv(
  events: LedgerEvent[],
  customers: Customer[],
  walkInLabel = 'Walk-in',
): string {
  const customerMap = new Map(customers.map((c) => [c.id, c.name]));
  const reversedIds = getReversedEventIds(events);
  const headers = [
    'Timestamp',
    'Customer',
    'Type',
    'Mode',
    'Amount (INR)',
    'Balance Delta (INR)',
    'Items',
    'Status',
  ];

  const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const rows = events.map((ev) => {
    const dt = new Date(ev.ts).toISOString();
    const customerName = ev.customerId ? (customerMap.get(ev.customerId) ?? 'Unknown') : walkInLabel;
    const amountInr = (ev.amountPaise / 100).toFixed(2);
    const deltaInr = (ev.deltaPaise / 100).toFixed(2);
    const items = formatItemsList(ev.items);
    const status = reversedIds.has(ev.id) ? 'Reversed' : 'Active';
    return [
      dt,
      customerName,
      ev.type,
      ev.payment ?? '',
      amountInr,
      deltaInr,
      items,
      status,
    ]
      .map(escapeCell)
      .join(',');
  });

  return '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\n');
}

export function exportCustomersToCsv(
  customers: Customer[],
  events: LedgerEvent[],
): string {
  const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const headers = ['Name', 'Phone', 'Language', 'Aliases', 'Balance (INR)', 'Overdue (INR)', 'Credit Sales', 'Last Payment'];
  const rows = customers.map((c) => {
    const aging = computeCustomerAging(c.id, events);
    const lastPayment = aging.lastPaymentTs
      ? new Date(aging.lastPaymentTs).toISOString().slice(0, 10)
      : '';
    return [
      c.name,
      c.phone ?? '',
      c.language,
      c.aliases.join(' | '),
      (aging.balancePaise / 100).toFixed(2),
      (aging.overduePaise / 100).toFixed(2),
      String(aging.creditSaleCount),
      lastPayment,
    ].map(escapeCell).join(',');
  });
  return '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\n');
}

/**
 * Recompute every stored delta from source data (v1 parity). Tolerant of legacy
 * events that predate idempotency keys.
 */
export function verifyLedger(events: LedgerEvent[]): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const keys = new Set<string>();
  const byId = new Map(events.map((event) => [event.id, event]));

  for (const event of events) {
    if (event.idempotencyKey) {
      if (keys.has(event.idempotencyKey)) errors.push(`duplicate idempotency key: ${event.idempotencyKey}`);
      keys.add(event.idempotencyKey);
    }

    let expected: number;
    if (event.type === 'sale') {
      expected = event.payment === 'credit' ? event.amountPaise : 0;
    } else if (event.type === 'payment' || event.type === 'writeoff') {
      expected = -event.amountPaise;
    } else if (event.type === 'adjustment') {
      const target = event.targetEventId ? byId.get(event.targetEventId) : undefined;
      if (!target || target.type !== 'sale') {
        errors.push(`adjustment ${event.id} targets a missing sale`);
        continue;
      }
      let before = target.amountPaise;
      for (const other of events) {
        if (
          other.type === 'adjustment' && other.targetEventId === target.id && other.id !== event.id &&
          other.ts <= event.ts && !events.some((r) => r.type === 'reversal' && r.targetEventId === other.id)
        ) {
          before += other.deltaPaise;
        }
      }
      expected = target.payment === 'cash' ? 0 : event.amountPaise - (event.baseAmountPaise ?? before);
    } else if (event.type === 'reversal') {
      if (event.targetEventId?.startsWith('rev_') || (event.targetEventId && byId.get(event.targetEventId)?.type === 'reversal')) {
        errors.push(`reversal ${event.id} targets another reversal`);
      }
      const target = event.targetEventId ? byId.get(event.targetEventId) : undefined;
      expected = target ? -getEffectiveEventDelta(target, events.filter((e) => e.ts <= event.ts)) : 0;
    } else {
      expected = event.deltaPaise;
    }
    if (event.deltaPaise !== expected) {
      errors.push(`${event.type} ${event.id} has delta ${event.deltaPaise}, expected ${expected}`);
    }
  }

  const groups = new Map<string, LedgerEvent[]>();
  for (const event of events) {
    if (!event.groupId || event.type === 'reversal') continue;
    groups.set(event.groupId, [...(groups.get(event.groupId) ?? []), event]);
  }
  for (const [groupId, members] of groups) {
    const reversedCount = members.filter((member) =>
      events.some((r) => r.type === 'reversal' && r.targetEventId === member.id),
    ).length;
    if (reversedCount > 0 && reversedCount < members.length) {
      errors.push(`group ${groupId} is partially reversed (${reversedCount}/${members.length})`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  data?: Pick<PersistedStoreV1, 'customers' | 'events' | 'reminderLogs' | 'settings'>;
  summary?: {
    customerCount: number;
    eventCount: number;
    shopName: string;
    totalOutstandingFormatted: string;
  };
}

export function validateBackupJson(rawText: string): BackupValidationResult {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Invalid JSON object.' };
    }
    if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.events)) {
      return { valid: false, error: 'Backup must include customers and events arrays.' };
    }
    for (const c of parsed.customers) {
      if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') {
        return { valid: false, error: 'One or more customer records are invalid.' };
      }
    }
    for (const e of parsed.events) {
      if (
        !e ||
        typeof e.id !== 'string' ||
        typeof e.ts !== 'number' ||
        typeof e.amountPaise !== 'number' ||
        typeof e.deltaPaise !== 'number'
      ) {
        return { valid: false, error: 'One or more ledger event records are invalid.' };
      }
    }

    for (const e of parsed.events) {
      if (!Number.isSafeInteger(e.amountPaise) || !Number.isSafeInteger(e.deltaPaise)) {
        return { valid: false, error: 'Money values must be integer paise.' };
      }
    }
    const verification = verifyLedger(parsed.events);
    if (!verification.ok) {
      return {
        valid: false,
        error: `Ledger integrity check failed: ${verification.errors[0]}`,
      };
    }

    const metrics = computeDashboardMetrics(parsed.customers, parsed.events);
    const reminderLogs = Array.isArray(parsed.reminderLogs) ? parsed.reminderLogs : [];

    return {
      valid: true,
      data: {
        customers: parsed.customers,
        events: parsed.events,
        reminderLogs,
        settings: parsed.settings,
      },
      summary: {
        customerCount: parsed.customers.length,
        eventCount: parsed.events.length,
        shopName: parsed.settings?.shopName || 'Sri Lakshmi Stores',
        totalOutstandingFormatted: formatINR(metrics.totalOutstandingPaise),
      },
    };
  } catch {
    return { valid: false, error: 'File is not valid JSON.' };
  }
}
