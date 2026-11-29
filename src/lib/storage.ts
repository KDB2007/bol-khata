import type { PersistedStoreV1, Settings } from '@/types/ledger';

export const STORAGE_KEY = 'bolkhata.v1';

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  voiceLocale: 'hi',
  shopName: 'Sri Lakshmi Stores',
  ownerName: 'Rajesh',
  shopType: 'kirana',
  upiId: 'srilakshmi@upi',
  speakReplies: true,
  speechRate: 1,
  textSize: 'normal',
  dailyBriefOnOpen: false,
  fastMode: true,
  keepTranscripts: false,
  devPanel: false,
  typedBox: true,
  sttEngine: 'server',
};

export function createInitialStore(): PersistedStoreV1 {
  return {
    version: 1,
    customers: [],
    events: [],
    reminderLogs: [],
    settings: { ...DEFAULT_SETTINGS },
    user: null,
    onboardedPhones: {},
    tourCompleted: false,
    learnedCorrections: [],
  };
}

export function loadPersistedStore(): PersistedStoreV1 {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialStore();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createInitialStore();

    return {
      version: 1,
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      reminderLogs: Array.isArray(parsed.reminderLogs) ? parsed.reminderLogs : [],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
      user: parsed.user ?? null,
      onboardedPhones:
        parsed.onboardedPhones && typeof parsed.onboardedPhones === 'object'
          ? parsed.onboardedPhones
          : {},
      tourCompleted: Boolean(parsed.tourCompleted),
      learnedCorrections: Array.isArray(parsed.learnedCorrections)
        ? parsed.learnedCorrections.filter(
            (entry: unknown) =>
              entry && typeof entry === 'object' &&
              typeof (entry as { wrong?: unknown }).wrong === 'string' &&
              typeof (entry as { right?: unknown }).right === 'string',
          ).slice(-20)
        : [],
    };
  } catch {
    return createInitialStore();
  }
}

export function savePersistedStore(store: PersistedStoreV1): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors in restricted environments
  }
}

/* Per-profile ledger snapshots. The active profile lives in the main store;
 * switching profiles snapshots the old ledger and restores the new one, so two
 * shops on the same browser never share customers or events (v1 parity). */

export function ledgerKeyForPhone(phone: string): string {
  return `${STORAGE_KEY}.ledger.${phone.replace(/\D/g, '') || 'demo'}`;
}

export function loadLedgerForPhone(
  phone: string,
): Pick<PersistedStoreV1, 'customers' | 'events' | 'reminderLogs'> | null {
  try {
    const raw = window.localStorage.getItem(ledgerKeyForPhone(phone));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      reminderLogs: Array.isArray(parsed.reminderLogs) ? parsed.reminderLogs : [],
    };
  } catch {
    return null;
  }
}

export function saveLedgerForPhone(
  phone: string,
  store: Pick<PersistedStoreV1, 'customers' | 'events' | 'reminderLogs'>,
): void {
  try {
    window.localStorage.setItem(
      ledgerKeyForPhone(phone),
      JSON.stringify({
        customers: store.customers,
        events: store.events,
        reminderLogs: store.reminderLogs,
      }),
    );
  } catch {
    // Ignore quota errors in restricted environments
  }
}
