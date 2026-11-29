import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  fillTemplate,
  SPOKEN_TEMPLATES,
  UI_STRINGS,
  type StringKey,
} from '@/i18n/translations';
import {
  computeCustomerAging,
  computeDashboardMetrics,
  getEffectiveEventDelta,
  getLatestUndoableGroup,
  type DashboardMetrics,
} from '@/lib/ledgerEngine';
import {
  customersWithLearnedAliases,
  learnFromCustomerCorrection,
  learnedVocabulary,
} from '@/lib/corrections';
import { isLikelyHallucination, sanitizeTranscript } from '@/lib/hallucination';
import { formatINR, formatSpokenRupees } from '@/lib/money';
import { createSeedData } from '@/lib/seedData';
import { transliterateToLatin } from '@/lib/transliterate';
import {
  createInitialStore,
  DEFAULT_SETTINGS,
  loadLedgerForPhone,
  loadPersistedStore,
  saveLedgerForPhone,
  savePersistedStore,
} from '@/lib/storage';
import type {
  AssistantReplyCard,
  Customer,
  DevTraceEntry,
  DialogueClarification,
  EventItem,
  LedgerEvent,
  MicState,
  PendingAction,
  PersistedStoreV1,
  Settings,
  ShopType,
  UILanguage,
  VoiceLocale,
} from '@/types/ledger';
import { extractIntent } from '@/lib/extractor';
import {
  buildPendingSpokenConfirmation,
  processUtteranceInContext,
} from '@/voice/dialogueController';
import {
  buildVocabulary,
  canCaptureSpeech,
  getEngineLabel,
  refreshSpeechEngine,
  startSpeechCapture,
  warmSpeechEngine,
  type ActiveCaptureSession,
  type CaptureMeta,
} from '@/voice/speechCapture';
import { speakText, stopSpeaking } from '@/voice/speechOutput';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  canUndo?: boolean;
}

interface LedgerContextValue {
  store: PersistedStoreV1;
  metrics: DashboardMetrics;
  isOnline: boolean;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
  uiLanguage: UILanguage;
  voiceLocale: VoiceLocale;
  setLanguage: (lang: UILanguage) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  // Auth & Onboarding
  loginWithPhone: (phone: string) => { alreadyOnboarded: boolean };
  startDemoShop: () => void;
  completeOnboarding: (payload: {
    language: UILanguage;
    shopName: string;
    ownerName: string;
    shopType: ShopType;
    upiId?: string;
    useSampleData: boolean;
  }) => void;
  logout: () => void;
  completeTour: () => void;
  // Ledger Operations
  addCustomer: (input: {
    name: string;
    phone?: string;
    language?: VoiceLocale;
    aliases?: string[];
  }) => Customer;
  updateCustomer: (
    id: string,
    patch: Partial<Pick<Customer, 'name' | 'phone' | 'language' | 'aliases'>>,
  ) => void;
  recordManualTransaction: (input: {
    customerId?: string;
    type: 'credit_sale' | 'cash_sale' | 'payment' | 'writeoff';
    amountPaise: number;
    items?: EventItem[];
    note?: string;
  }) => void;
  recordManualAdjustment: (targetEventId: string, newAmountPaise: number) => void;
  undoLatest: () => boolean;
  markReminderSent: (customerId: string, overduePaise: number) => void;
  loadSampleData: () => void;
  replaceFromBackup: (
    data: Pick<PersistedStoreV1, 'customers' | 'events' | 'reminderLogs' | 'settings'>,
  ) => void;
  resetAllData: () => void;
  // Toasts
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  // Voice Assistant
  micState: MicState;
  /** RMS level (0..1) from the recorder AudioWorklet, for the level meter. */
  micLevel: number;
  liveTranscript: string;
  pendingAction: PendingAction | null;
  clarification: DialogueClarification | null;
  assistantReply: AssistantReplyCard | null;
  voiceSheetOpen: boolean;
  setVoiceSheetOpen: (open: boolean) => void;
  preselectedCustomerId?: string;
  setPreselectedCustomerId: (id?: string) => void;
  speechUnavailable: boolean;
  voiceMissingNotice: boolean;
  /** Active STT engine label and last measured transcription latency. */
  speechEngineLabel: string;
  sttLatencyMs?: number;
  consecutiveFailures: number;
  learnedCorrectionsCount: number;
  clearLearnedCorrections: () => void;
  devTraces: DevTraceEntry[];
  toggleMic: (options?: { customerId?: string }) => void;
  runUtterance: (
    text: string,
    options?: { simulated?: boolean; customerId?: string },
  ) => void;
  /** Short mic check used by Settings: returns transcript + latency. */
  testMicrophone: () => Promise<{ ok: boolean; text?: string; latencyMs?: number; engine: string }>;
  updatePendingAction: (updated: PendingAction, reread?: boolean) => void;
  confirmPending: () => void;
  discardPending: () => void;
  answerClarificationWithCustomer: (customer: Customer) => void;
  confirmCreateProposedCustomer: () => void;
  speakArbitrary: (text: string, localeOverride?: VoiceLocale) => void;
  // Global Modals & Navigation bridge
  helpSheetOpen: boolean;
  setHelpSheetOpen: (open: boolean) => void;
  activeReminderCustomerId: string | null;
  setActiveReminderCustomerId: (id: string | null) => void;
  startReminderQueue: boolean;
  clearStartReminderQueue: () => void;
  pendingNavigation: string | null;
  clearPendingNavigation: () => void;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function LedgerProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = useState<PersistedStoreV1>(() => loadPersistedStore());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Voice & Ephemeral UI state (never persisted to localStorage)
  const [micState, setMicState] = useState<MicState>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const lastLevelUpdateRef = useRef(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [clarification, setClarification] = useState<DialogueClarification | null>(null);
  const [assistantReply, setAssistantReply] = useState<AssistantReplyCard | null>(null);
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | undefined>();
  const [speechUnavailable, setSpeechUnavailable] = useState<boolean>(
    () => !canCaptureSpeech(),
  );
  const [voiceMissingNotice, setVoiceMissingNotice] = useState(false);
  const [speechEngineLabel, setSpeechEngineLabel] = useState(getEngineLabel());
  const [sttLatencyMs, setSttLatencyMs] = useState<number | undefined>();
  const [consecutiveFailures, setConsecutiveFailures] = useState(0);
  const [devTraces, setDevTraces] = useState<DevTraceEntry[]>([]);
  const [helpSheetOpen, setHelpSheetOpen] = useState(false);
  const [activeReminderCustomerId, setActiveReminderCustomerId] = useState<string | null>(null);
  const [startReminderQueue, setStartReminderQueue] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);

  const captureSessionRef = useRef<ActiveCaptureSession | null>(null);
  const captureActiveRef = useRef(false);
  const lastSpokenTextRef = useRef<string>('');
  const storeRef = useRef(store);
  storeRef.current = store;
  const pendingRef = useRef(pendingAction);
  pendingRef.current = pendingAction;
  const clarificationRef = useRef(clarification);
  clarificationRef.current = clarification;
  const failuresRef = useRef(0);
  const lastUtteranceRef = useRef<{ text: string; ts: number }>({ text: '', ts: 0 });

  // Warm the /api/health cache so the first mic tap can choose the best engine.
  useEffect(() => {
    void warmSpeechEngine().then(() => {
      setSpeechEngineLabel(getEngineLabel());
      setSpeechUnavailable(!canCaptureSpeech());
    });
  }, []);

  // Persist store on change
  useEffect(() => {
    savePersistedStore(store);
    if (store.user?.phone) saveLedgerForPhone(store.user.phone, store);
  }, [store]);

  // Apply global text-size scaling on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-text-size', store.settings.textSize);
  }, [store.settings.textSize]);

  // Online / Offline listeners
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const uiLanguage = store.settings.language;
  const voiceLocale: VoiceLocale =
    uiLanguage === 'kn' ? 'kn' : store.settings.voiceLocale || 'hi';

  const t = useCallback(
    (key: StringKey, vars?: Record<string, string | number>): string => {
      const dict = UI_STRINGS[uiLanguage] ?? UI_STRINGS.en;
      const raw = dict[key] ?? UI_STRINGS.en[key] ?? key;
      return vars ? fillTemplate(raw, vars) : raw;
    },
    [uiLanguage],
  );

  const metrics = useMemo(
    () => computeDashboardMetrics(store.customers, store.events),
    [store.customers, store.events],
  );

  const updateMicLevel = useCallback((rms: number) => {
    const now = Date.now();
    if (now - lastLevelUpdateRef.current < 90) return;
    lastLevelUpdateRef.current = now;
    setMicLevel(Math.max(0, Math.min(1, rms * 12)));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const speakReplyString = useCallback(
    (
      text: string,
      opts?: { slowDown?: boolean; localeOverride?: VoiceLocale; onDone?: () => void },
    ) => {
      if (!text) {
        opts?.onDone?.();
        return;
      }
      lastSpokenTextRef.current = text;
      const currentSettings = storeRef.current.settings;
      const targetLocale =
        opts?.localeOverride ??
        (currentSettings.language === 'kn' ? 'kn' : 'hi');

      if (!currentSettings.speakReplies) {
        opts?.onDone?.();
        return;
      }

      const res = speakText(text, {
        locale: targetLocale,
        rate: currentSettings.speechRate,
        enabled: currentSettings.speakReplies,
        slowDown: opts?.slowDown,
        onStart: () => {
          // Do not overwrite 'listening' while a real capture is live.
          if (!captureActiveRef.current) setMicState('speaking');
        },
        onEnd: () => {
          setMicState((prev) =>
            prev === 'speaking' && !captureActiveRef.current ? 'idle' : prev,
          );
          opts?.onDone?.();
        },
      });
      if (!res.voiceFound) {
        setVoiceMissingNotice(true);
      }
    },
    [],
  );

  const setLanguage = useCallback((lang: UILanguage) => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        language: lang,
        voiceLocale: lang === 'kn' ? 'kn' : 'hi',
      },
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  // Auth & Onboarding
  const loginWithPhone = useCallback((phone: string) => {
    const current = storeRef.current;
    const switching = Boolean(current.user?.phone && current.user.phone !== phone);
    if (switching && current.user?.phone) {
      saveLedgerForPhone(current.user.phone, current);
    }
    const knownProfile = current.onboardedPhones[phone];
    const savedLedger = switching ? loadLedgerForPhone(phone) : null;
    const alreadyOnboarded = Boolean(knownProfile || savedLedger);

    setStore((prev) => ({
      ...prev,
      ...(savedLedger ?? {}),
      user: { phone, onboarded: alreadyOnboarded },
      settings: knownProfile
        ? {
            ...prev.settings,
            shopName: knownProfile.shopName ?? prev.settings.shopName,
            ownerName: knownProfile.ownerName ?? prev.settings.ownerName,
            shopType: knownProfile.shopType ?? prev.settings.shopType,
            upiId: knownProfile.upiId ?? prev.settings.upiId,
          }
        : prev.settings,
    }));

    return { alreadyOnboarded };
  }, []);

  const startDemoShop = useCallback(() => {
    setStore((prev) => {
      const hasData = prev.customers.length > 0 || prev.events.length > 0;
      const seed = hasData
        ? {
            customers: prev.customers,
            events: prev.events,
            reminderLogs: prev.reminderLogs,
          }
        : createSeedData();
      return {
        ...prev,
        ...seed,
        settings: {
          ...prev.settings,
          language: 'en',
          voiceLocale: 'hi',
          shopName: prev.settings.shopName || 'Sri Lakshmi Stores',
          ownerName: prev.settings.ownerName || 'Rajesh',
        },
        user: {
          phone: '9845012345',
          onboarded: true,
          isDemo: true,
        },
        tourCompleted: true,
      };
    });
  }, []);

  const completeOnboarding = useCallback(
    (payload: {
      language: UILanguage;
      shopName: string;
      ownerName: string;
      shopType: ShopType;
      upiId?: string;
      useSampleData: boolean;
    }) => {
      setStore((prev) => {
        const phone = prev.user?.phone || '9845012345';
        const seed = payload.useSampleData
          ? createSeedData()
          : { customers: [], events: [], reminderLogs: [] };
        return {
          ...prev,
          customers: seed.customers,
          events: seed.events,
          reminderLogs: seed.reminderLogs,
          settings: {
            ...prev.settings,
            language: payload.language,
            voiceLocale: payload.language === 'kn' ? 'kn' : 'hi',
            shopName: payload.shopName.trim() || 'Sri Lakshmi Stores',
            ownerName: payload.ownerName.trim(),
            shopType: payload.shopType,
            upiId: payload.upiId?.trim() || undefined,
          },
          user: {
            phone,
            onboarded: true,
          },
          onboardedPhones: {
            ...prev.onboardedPhones,
            [phone]: {
              shopName: payload.shopName.trim() || 'Sri Lakshmi Stores',
              ownerName: payload.ownerName.trim(),
              shopType: payload.shopType,
              upiId: payload.upiId?.trim() || undefined,
            },
          },
          tourCompleted: false,
        };
      });
    },
    [],
  );

  const logout = useCallback(() => {
    const current = storeRef.current;
    if (current.user?.phone) saveLedgerForPhone(current.user.phone, current);
    stopSpeaking();
    if (captureActiveRef.current) {
      const session = captureSessionRef.current;
      captureActiveRef.current = false;
      captureSessionRef.current = null;
      session?.abort();
    }
    setPendingAction(null);
    setClarification(null);
    setVoiceSheetOpen(false);
    setStore((prev) => ({
      ...prev,
      user: null,
    }));
  }, []);

  const completeTour = useCallback(() => {
    setStore((prev) => ({ ...prev, tourCompleted: true }));
  }, []);

  // Customer & Ledger CRUD
  const addCustomer = useCallback(
    (input: {
      name: string;
      phone?: string;
      language?: VoiceLocale;
      aliases?: string[];
    }): Customer => {
      const spokenName = input.name.trim();
      const autoAliases = Array.from(new Set([
        spokenName.toLowerCase(),
        transliterateToLatin(spokenName),
      ].filter((alias) => alias && alias !== spokenName)));
      const newCustomer: Customer = {
        id: uid('cust'),
        name: spokenName,
        aliases: Array.from(new Set([...(input.aliases ?? []), ...autoAliases])),
        language: input.language ?? (storeRef.current.settings.language === 'kn' ? 'kn' : 'hi'),
        phone: input.phone?.replace(/\D/g, '').slice(-10) || undefined,
        createdAt: Date.now(),
      };
      setStore((prev) => ({
        ...prev,
        customers: [...prev.customers, newCustomer],
      }));
      return newCustomer;
    },
    [],
  );

  const updateCustomer = useCallback(
    (
      id: string,
      patch: Partial<Pick<Customer, 'name' | 'phone' | 'language' | 'aliases'>>,
    ) => {
      setStore((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
      pushToast({ message: 'Customer updated', tone: 'success' });
    },
    [pushToast],
  );

  const undoLatest = useCallback((): boolean => {
    const current = storeRef.current;
    const group = getLatestUndoableGroup(current.events);
    if (group.length === 0) return false;

    const now = Date.now();
    const reversals: LedgerEvent[] = group.map((target, idx) => {
      const effDelta = getEffectiveEventDelta(target, current.events);
      return {
        id: uid(`rev-${idx}`),
        ts: now + idx,
        type: 'reversal',
        customerId: target.customerId,
        amountPaise: target.amountPaise,
        deltaPaise: -effDelta,
        targetEventId: target.id,
      };
    });

    setStore((prev) => ({
      ...prev,
      events: [...prev.events, ...reversals],
    }));

    const tpl = SPOKEN_TEMPLATES[current.settings.language === 'kn' ? 'kn' : 'hi'];
    pushToast({ message: tpl.undone, tone: 'info' });
    speakReplyString(tpl.undone);
    return true;
  }, [pushToast, speakReplyString]);

  const commitActionInternal = useCallback(
    (action: PendingAction) => {
      const current = storeRef.current;
      const loc: VoiceLocale = current.settings.language === 'kn' ? 'kn' : 'hi';
      const tpl = SPOKEN_TEMPLATES[loc];
      const now = Date.now();
      const keepSpoken = current.settings.keepTranscripts ? action.transcript : undefined;

      if (action.kind === 'add_customer' && action.customerName) {
        const created = addCustomer({ name: action.customerName, language: loc });
        const msg = fillTemplate(tpl.customer_added, { customer: created.name });
        setAssistantReply({
          id: uid('rep'),
          ts: now,
          title: created.name,
          body: msg,
          spokenText: msg,
          tone: 'success',
        });
        pushToast({ message: msg, tone: 'success' });
        speakReplyString(msg);
        return;
      }

      if (action.kind === 'undo' && action.targetEventIds?.length) {
        const targets = current.events.filter((e) => action.targetEventIds!.includes(e.id));
        const reversals: LedgerEvent[] = targets.map((target, idx) => ({
          id: uid(`rev-${idx}`),
          ts: now + idx,
          type: 'reversal',
          customerId: target.customerId,
          amountPaise: target.amountPaise,
          deltaPaise: -getEffectiveEventDelta(target, current.events),
          targetEventId: target.id,
          spokenText: keepSpoken,
        }));
        const nextEvents = [...current.events, ...reversals];
        setStore((prev) => ({ ...prev, events: nextEvents }));
        setAssistantReply({
          id: uid('rep'),
          ts: now,
          title: current.settings.language === 'en' ? 'Entry Reversed' : tpl.undone,
          body: tpl.undone,
          spokenText: tpl.undone,
          tone: 'success',
        });
        pushToast({ message: tpl.undone, tone: 'info' });
        speakReplyString(tpl.undone);
        return;
      }

      const newEvents: LedgerEvent[] = [];

      if (action.kind === 'credit_sale') {
        newEvents.push({
          id: uid('ev'),
          ts: now,
          type: 'sale',
          payment: 'credit',
          customerId: action.customerId,
          amountPaise: action.amountPaise,
          deltaPaise: action.amountPaise,
          items: action.items.length > 0 ? action.items : undefined,
          spokenText: keepSpoken,
        });
      } else if (action.kind === 'cash_sale') {
        newEvents.push({
          id: uid('ev'),
          ts: now,
          type: 'sale',
          payment: 'cash',
          customerId: action.customerId,
          amountPaise: action.amountPaise,
          deltaPaise: 0,
          items: action.items.length > 0 ? action.items : undefined,
          spokenText: keepSpoken,
        });
      } else if (action.kind === 'part_payment_sale') {
        const grp = uid('grp');
        const paidNow = action.paidNowPaise ?? 0;
        newEvents.push(
          {
            id: uid('ev-sale'),
            ts: now,
            type: 'sale',
            payment: 'credit',
            customerId: action.customerId,
            amountPaise: action.amountPaise,
            deltaPaise: action.amountPaise,
            items: action.items.length > 0 ? action.items : undefined,
            groupId: grp,
            spokenText: keepSpoken,
          },
          {
            id: uid('ev-pay'),
            ts: now + 1,
            type: 'payment',
            customerId: action.customerId,
            amountPaise: paidNow,
            deltaPaise: -paidNow,
            groupId: grp,
            spokenText: keepSpoken,
          },
        );
      } else if (action.kind === 'payment') {
        newEvents.push({
          id: uid('ev'),
          ts: now,
          type: 'payment',
          customerId: action.customerId,
          amountPaise: action.amountPaise,
          deltaPaise: -action.amountPaise,
          spokenText: keepSpoken,
        });
      } else if (action.kind === 'writeoff') {
        newEvents.push({
          id: uid('ev'),
          ts: now,
          type: 'writeoff',
          customerId: action.customerId,
          amountPaise: action.amountPaise,
          deltaPaise: -action.amountPaise,
          spokenText: keepSpoken,
        });
      } else if (action.kind === 'adjustment' && action.targetEventIds?.[0]) {
        const target = current.events.find((e) => e.id === action.targetEventIds![0]);
        if (target) {
          const currentEffective = getEffectiveEventDelta(target, current.events);
          const diff = action.amountPaise - currentEffective;
          newEvents.push({
            id: uid('ev-adj'),
            ts: now,
            type: 'adjustment',
            customerId: target.customerId,
            amountPaise: action.amountPaise,
            baseAmountPaise: currentEffective,
            deltaPaise: diff,
            targetEventId: target.id,
            items: action.items.length > 0 ? action.items : target.items,
            spokenText: keepSpoken,
          });
        }
      }

      if (newEvents.length === 0) return;
      for (const event of newEvents) event.idempotencyKey ??= uid('idem');

      const updatedEvents = [...current.events, ...newEvents];
      setStore((prev) => ({
        ...prev,
        events: updatedEvents,
      }));

      let spoken = '';
      let displayBody = '';
      if (action.customerId && action.customerName) {
        const nextAging = computeCustomerAging(action.customerId, updatedEvents, now);
        spoken = fillTemplate(tpl.saved, {
          customer: action.customerName,
          balance: formatSpokenRupees(Math.abs(nextAging.balancePaise)),
        });
        displayBody =
          current.settings.language === 'en'
            ? `Saved! ${action.customerName}'s balance is now ${nextAging.balancePaise < 0 ? `Advance ${formatINR(Math.abs(nextAging.balancePaise))}` : formatINR(nextAging.balancePaise)}.`
            : spoken;
      } else {
        spoken = fillTemplate(tpl.saved_cash, {
          amount: formatSpokenRupees(action.amountPaise),
        });
        displayBody =
          current.settings.language === 'en'
            ? `Saved ${formatINR(action.amountPaise)} cash sale.`
            : spoken;
      }

      setAssistantReply({
        id: uid('rep'),
        ts: now,
        title: current.settings.language === 'en' ? 'Saved to Ledger' : 'खाते में दर्ज',
        body: displayBody,
        spokenText: spoken,
        tone: 'success',
      });

      pushToast({ message: displayBody, tone: 'success', canUndo: true });
      speakReplyString(spoken);

      // Record committed IDs on most recent devTrace if present
      setDevTraces((prev) => {
        if (prev.length === 0) return prev;
        const [latest, ...rest] = prev;
        return [
          { ...latest, committedEventIds: newEvents.map((e) => e.id) },
          ...rest,
        ];
      });
    },
    [addCustomer, pushToast, speakReplyString],
  );

  const recordManualTransaction = useCallback(
    (input: {
      customerId?: string;
      type: 'credit_sale' | 'cash_sale' | 'payment' | 'writeoff';
      amountPaise: number;
      items?: EventItem[];
      note?: string;
    }) => {
      if (input.amountPaise <= 0) return;
      const now = Date.now();
      let newEv: LedgerEvent;

      if (input.type === 'credit_sale') {
        newEv = {
          id: uid('ev'),
          ts: now,
          type: 'sale',
          payment: 'credit',
          customerId: input.customerId,
          amountPaise: input.amountPaise,
          deltaPaise: input.amountPaise,
          items: input.items,
          note: input.note,
        };
      } else if (input.type === 'cash_sale') {
        newEv = {
          id: uid('ev'),
          ts: now,
          type: 'sale',
          payment: 'cash',
          customerId: input.customerId,
          amountPaise: input.amountPaise,
          deltaPaise: 0,
          items: input.items,
          note: input.note,
        };
      } else if (input.type === 'payment') {
        newEv = {
          id: uid('ev'),
          ts: now,
          type: 'payment',
          customerId: input.customerId,
          amountPaise: input.amountPaise,
          deltaPaise: -input.amountPaise,
          note: input.note,
        };
      } else {
        newEv = {
          id: uid('ev'),
          ts: now,
          type: 'writeoff',
          customerId: input.customerId,
          amountPaise: input.amountPaise,
          deltaPaise: -input.amountPaise,
          note: input.note,
        };
      }

      setStore((prev) => ({
        ...prev,
        events: [...prev.events, newEv],
      }));
      pushToast({
        message: `Saved ${formatINR(input.amountPaise)}`,
        tone: 'success',
        canUndo: true,
      });
    },
    [pushToast],
  );

  const recordManualAdjustment = useCallback(
    (targetEventId: string, newAmountPaise: number) => {
      const current = storeRef.current;
      const target = current.events.find((e) => e.id === targetEventId);
      if (!target) return;
      const eff = getEffectiveEventDelta(target, current.events);
      const diff = newAmountPaise - eff;
      if (diff === 0) return;

      const adj: LedgerEvent = {
        id: uid('ev-adj'),
        ts: Date.now(),
        type: 'adjustment',
        customerId: target.customerId,
        amountPaise: newAmountPaise,
        baseAmountPaise: eff,
        deltaPaise: diff,
        targetEventId: target.id,
        idempotencyKey: uid('idem'),
      };
      setStore((prev) => ({
        ...prev,
        events: [...prev.events, adj],
      }));
      pushToast({
        message: `Adjusted entry to ${formatINR(newAmountPaise)}`,
        tone: 'success',
        canUndo: true,
      });
    },
    [pushToast],
  );

  const markReminderSent = useCallback(
    (customerId: string, overduePaise: number) => {
      setStore((prev) => ({
        ...prev,
        reminderLogs: [
          ...prev.reminderLogs,
          {
            id: uid('rem'),
            ts: Date.now(),
            customerId,
            overduePaise,
          },
        ],
      }));
      pushToast({ message: 'Marked reminder as sent', tone: 'success' });
    },
    [pushToast],
  );

  const loadSampleData = useCallback(() => {
    const seed = createSeedData();
    setStore((prev) => ({
      ...prev,
      customers: seed.customers,
      events: seed.events,
      reminderLogs: seed.reminderLogs,
    }));
    pushToast({ message: 'Sample data loaded', tone: 'success' });
  }, [pushToast]);

  const replaceFromBackup = useCallback(
    (data: Pick<PersistedStoreV1, 'customers' | 'events' | 'reminderLogs' | 'settings'>) => {
      setStore((prev) => ({
        ...prev,
        customers: data.customers,
        events: data.events,
        reminderLogs: data.reminderLogs,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(data.settings ?? prev.settings),
        },
      }));
      pushToast({ message: 'Backup imported successfully', tone: 'success' });
    },
    [pushToast],
  );

  const resetAllData = useCallback(() => {
    setPendingAction(null);
    setClarification(null);
    setStore((prev) => ({
      ...createInitialStore(),
      settings: prev.settings,
      user: prev.user,
      onboardedPhones: prev.onboardedPhones,
      tourCompleted: true,
    }));
    pushToast({ message: 'All ledger data has been reset', tone: 'warning' });
  }, [pushToast]);

  // Core Voice Pipeline execution
  const executePipeline = useCallback(
    async (
      transcript: string,
      options?: {
        fromRealMic?: boolean;
        customerId?: string;
        overrideCustomers?: Customer[];
        meta?: CaptureMeta;
      },
    ) => {
      const current = storeRef.current;
      const loc: VoiceLocale = current.settings.language === 'kn' ? 'kn' : 'hi';
      const customersList = options?.overrideCustomers ?? current.customers;

      // Ghost Pepper-style deterministic sanitation runs on every transcript
      // (mic, typed, chips) before the parser. No model can edit money or names.
      const clean = sanitizeTranscript(transcript);
      if (!clean) return;

      // Ignore an accidental duplicate utterance within 5 s, but never block
      // a short yes/no (needed by the two-step warning gate).
      const isShortReply = /^(haan|ha|han|nahi|na|yes|no|ok|houdu|sari|illa|हाँ|हां|नहीं|ಹೌದು|ಇಲ್ಲ)$/i.test(clean);
      const now = Date.now();
      if (
        !isShortReply &&
        now - lastUtteranceRef.current.ts < 5000 &&
        lastUtteranceRef.current.text === clean
      ) {
        return;
      }
      lastUtteranceRef.current = { text: clean, ts: now };

      if (options?.meta && isLikelyHallucination(clean, options.meta)) {
        failuresRef.current += 1;
        setConsecutiveFailures(failuresRef.current);
        const tpl = SPOKEN_TEMPLATES[loc];
        setAssistantReply({
          id: uid('rep'),
          ts: Date.now(),
          title: tpl.unclear_audio,
          body: tpl.unclear_audio,
          spokenText: tpl.unclear_audio,
          tone: 'warning',
        });
        speakReplyString(tpl.unclear_audio);
        return;
      }
      failuresRef.current = 0;
      setConsecutiveFailures(0);

      const outcome = await processUtteranceInContext(clean, {
        customers: customersList,
        events: current.events,
        voiceLocale: loc,
        uiLanguage: current.settings.language,
        pending: pendingRef.current,
        clarification: clarificationRef.current,
        preselectedCustomerId: options?.customerId ?? preselectedCustomerId,
        fastMode: current.settings.fastMode,
      });

      // Record Dev Panel trace (last 20 in memory, no audio)
      setDevTraces((prev) => [
        {
          id: uid('trace'),
          ts: Date.now(),
          transcript: clean,
          intent: outcome.intent,
          validationNotes: outcome.validationNotes,
          pendingSummary: outcome.nextPending
            ? `${outcome.nextPending.kind} (${outcome.nextPending.customerName ?? 'walk-in'}) ${formatINR(outcome.nextPending.amountPaise)}`
            : undefined,
        },
        ...prev.slice(0, 19),
      ]);

      // Ghost Pepper-style correction -> vocabulary feedback loop. Only exact
      // customer-name rewrites are learned; money is never learned.
      if (outcome.intent.kind === 'correction' && outcome.intent.secondCustomerQuery) {
        const learned = learnFromCustomerCorrection(
          clean,
          outcome.intent.customerQuery,
          outcome.intent.secondCustomerQuery,
          customersWithLearnedAliases(customersList, current.learnedCorrections),
          current.learnedCorrections,
        );
        if (learned !== current.learnedCorrections) {
          const pair = learned[learned.length - 1];
          setStore((prev) => ({
            ...prev,
            learnedCorrections: learned,
            customers: prev.customers.map((c) =>
              c.name === pair.right && !c.aliases.includes(pair.wrong)
                ? { ...c, aliases: [...c.aliases, pair.wrong] }
                : c,
            ),
          }));
        }
      }

      if (outcome.stopAudio) {
        stopSpeaking();
        if (captureActiveRef.current) {
          const session = captureSessionRef.current;
          captureActiveRef.current = false;
          captureSessionRef.current = null;
          session?.abort();
        }
        setMicState('idle');
        return;
      }

      if (outcome.repeatLast) {
        if (lastSpokenTextRef.current) {
          speakReplyString(lastSpokenTextRef.current);
        }
        return;
      }

      if (outcome.openHelp) {
        setHelpSheetOpen(true);
        return;
      }

      if (outcome.switchLanguageTo) {
        setLanguage(outcome.switchLanguageTo);
        return;
      }

      if (outcome.createCustomerImmediate) {
        const created = addCustomer({
          name: outcome.createCustomerImmediate.name,
          language: loc,
        });
        const contIntent = outcome.createCustomerImmediate.continueWithIntent;
        setClarification(null);
        if (contIntent && contIntent.kind !== 'add_customer') {
          // Immediately continue staging the original sale/payment with the newly added customer!
          const nextCustomers = [...customersList, created];
          pendingRef.current = null;
          clarificationRef.current = null;
          executePipeline(contIntent.rawText, {
            fromRealMic: options?.fromRealMic,
            customerId: created.id,
            overrideCustomers: nextCustomers,
          });
        } else {
          const msg = fillTemplate(SPOKEN_TEMPLATES[loc].customer_added, {
            customer: created.name,
          });
          setAssistantReply({
            id: uid('rep'),
            ts: Date.now(),
            title: created.name,
            body: msg,
            spokenText: msg,
            tone: 'success',
          });
          speakReplyString(msg);
        }
        return;
      }

      setPendingAction(outcome.nextPending);
      setClarification(outcome.nextClarification);

      if (outcome.commitAction) {
        commitActionInternal(outcome.commitAction);
        return;
      }

      if (outcome.navigateTo) {
        setPendingNavigation(outcome.navigateTo);
      }

      if (outcome.openReminderForCustomerId) {
        setActiveReminderCustomerId(outcome.openReminderForCustomerId);
      }
      if (outcome.prepareAllReminders) {
        setStartReminderQueue(true);
      }
      if (outcome.setPhone) {
        updateCustomer(outcome.setPhone.customerId, { phone: outcome.setPhone.phone });
      }
      if (outcome.setCustomerLanguage) {
        updateCustomer(outcome.setCustomerLanguage.customerId, {
          language: outcome.setCustomerLanguage.language,
        });
      }
      if (outcome.markReminderSent) {
        markReminderSent(outcome.markReminderSent.customerId, outcome.markReminderSent.overduePaise);
      }

      if (outcome.reply) {
        setAssistantReply(outcome.reply);
        speakReplyString(outcome.reply.spokenText, {
          slowDown: outcome.nextPending?.requiresSlowRead,
          onDone: () => {
            // Automatic turn-taking after real mic utterance when asking a question (6s timeout)
            if (options?.fromRealMic && outcome.shouldAutoListenFollowUp && canCaptureSpeech()) {
              const vocabulary = buildVocabulary(
                current.customers,
                learnedVocabulary(current.learnedCorrections),
              );
              const followSession = startSpeechCapture(
                loc,
                {
                  onStart: () => {
                    captureActiveRef.current = true;
                    setMicState('listening');
                  },
                  onInterim: (txt) => setLiveTranscript(sanitizeTranscript(txt)),
                  onLevel: updateMicLevel,
                  onFinal: (finalTxt, meta) => {
                    captureActiveRef.current = false;
                    captureSessionRef.current = null;
                    setMicLevel(0);
                    const finalClean = sanitizeTranscript(finalTxt);
                    setLiveTranscript(finalClean);
                    if (meta?.latencyMs) setSttLatencyMs(meta.latencyMs);
                    if (meta?.engine) setSpeechEngineLabel(meta.engine);
                    setMicState('thinking');
                    window.setTimeout(() => {
                      setMicState('idle');
                      executePipeline(finalClean, { fromRealMic: true, meta });
                    }, 400);
                  },
                  onError: (code) => {
                    captureActiveRef.current = false;
                    captureSessionRef.current = null;
                    setMicLevel(0);
                    setMicState('idle');
                    if (code !== 'aborted') speakReplyString(SPOKEN_TEMPLATES[loc].unclear_audio);
                  },
                  onEngine: (label) => setSpeechEngineLabel(label),
                },
                {
                  silenceMs: 1500,
                  maxWaitMs: 6000,
                  engine: current.settings.sttEngine,
                  vocabulary,
                  mode: pendingRef.current || clarificationRef.current ? 'confirm' : 'command',
                },
              );
              captureSessionRef.current = followSession;
            }
          },
        });
      }
    },
    [addCustomer, commitActionInternal, preselectedCustomerId, setLanguage, speakReplyString],
  );

  const runUtterance = useCallback(
    (text: string, options?: { simulated?: boolean; customerId?: string }) => {
      const trimmed = sanitizeTranscript(text);
      if (!trimmed) return;
      stopSpeaking();
      if (captureActiveRef.current) {
        const session = captureSessionRef.current;
        captureActiveRef.current = false;
        captureSessionRef.current = null;
        session?.abort();
      }
      setMicLevel(0);
      setVoiceSheetOpen(true);
      if (options?.customerId) {
        setPreselectedCustomerId(options.customerId);
      }

      if (options?.simulated) {
        setMicState('listening');
        setLiveTranscript(trimmed);
        window.setTimeout(() => {
          setMicState('thinking');
          window.setTimeout(() => {
            setMicState('idle');
            executePipeline(trimmed, {
              fromRealMic: false,
              customerId: options?.customerId,
            });
          }, 450);
        }, 750);
      } else {
        setLiveTranscript(trimmed);
        setMicState('thinking');
        window.setTimeout(() => {
          setMicState('idle');
          executePipeline(trimmed, {
            fromRealMic: false,
            customerId: options?.customerId,
          });
        }, 350);
      }
    },
    [executePipeline],
  );

  const toggleMic = useCallback(
    (options?: { customerId?: string }) => {
      if (options?.customerId) {
        setPreselectedCustomerId(options.customerId);
      }

      // Use a ref, never stale React state, to decide start vs stop. A ref
      // cannot lag behind a re-render, so a fast second tap always submits.
      if (captureActiveRef.current) {
        const session = captureSessionRef.current;
        captureActiveRef.current = false;
        captureSessionRef.current = null;
        setMicState('thinking');
        session?.stop();
        return;
      }

      // Interrupt if speaking: cancel the reply and discard any captured audio.
      if (micState === 'speaking') {
        stopSpeaking();
        setMicState('idle');
        return;
      }

      // Only open the sheet when starting. Opening it on every tap places a
      // z-50 overlay over the floating mic and swallows the second tap.
      setVoiceSheetOpen(true);
      const current = storeRef.current;
      const loc: VoiceLocale = current.settings.language === 'kn' ? 'kn' : 'hi';
      setLiveTranscript('');
      setSttLatencyMs(undefined);
      setMicLevel(0);
      captureActiveRef.current = true;

      const session = startSpeechCapture(
        loc,
        {
          onStart: () => {
            setSpeechUnavailable(false);
            setMicState('listening');
          },
          onInterim: (txt) => setLiveTranscript(sanitizeTranscript(txt)),
          onLevel: updateMicLevel,
          onEngine: (label) => setSpeechEngineLabel(label),
          onFinal: (finalTxt, meta) => {
            captureActiveRef.current = false;
            captureSessionRef.current = null;
            setMicLevel(0);
            const finalClean = sanitizeTranscript(finalTxt);
            setLiveTranscript(finalClean);
            if (meta?.latencyMs) setSttLatencyMs(meta.latencyMs);
            if (meta?.engine) setSpeechEngineLabel(meta.engine);
            setMicState('thinking');
            window.setTimeout(() => {
              setMicState('idle');
              executePipeline(finalClean, {
                fromRealMic: true,
                customerId: options?.customerId,
                meta,
              });
            }, 500);
          },
          onError: (code, message) => {
            captureActiveRef.current = false;
            captureSessionRef.current = null;
            setMicLevel(0);
            setMicState('idle');
            const tpl = SPOKEN_TEMPLATES[loc];
            const detail = message ? ` (${message})` : '';
            if (code === 'aborted') {
              // Intentional cancel (typing, TTS interrupt): reset quietly.
              return;
            }
            if (code === 'not-allowed') {
              setSpeechUnavailable(true);
              setAssistantReply({
                id: uid('rep'),
                ts: Date.now(),
                title: tpl.mic_denied,
                body: UI_STRINGS[current.settings.language].speechUnavailableBanner,
                spokenText: '',
                tone: 'warning',
              });
            } else if (code === 'no-speech') {
              failuresRef.current += 1;
              setConsecutiveFailures(failuresRef.current);
              setAssistantReply({
                id: uid('rep'),
                ts: Date.now(),
                title:
                  current.settings.language === 'en'
                    ? 'I could not hear that. Please say it again.'
                    : tpl.unclear_audio,
                body: tpl.unclear_audio,
                spokenText: tpl.unclear_audio,
                tone: 'warning',
              });
              speakReplyString(tpl.unclear_audio);
            } else {
              // 'other' / 'not-supported': surface the real code for diagnosis.
              setSpeechUnavailable(true);
              setAssistantReply({
                id: uid('rep'),
                ts: Date.now(),
                title: 'Speech model unavailable',
                body: `The speech model request failed${detail}. Check /api/health and the local Whisper service, then try again. Typed commands still work.`,
                spokenText: '',
                tone: 'warning',
              });
            }
          },
        },
        {
          vocabulary: buildVocabulary(
            current.customers,
            learnedVocabulary(current.learnedCorrections),
          ),
          mode: pendingRef.current || clarificationRef.current ? 'confirm' : 'command',
        },
      );

      captureSessionRef.current = session;
      if (!session) captureActiveRef.current = false;
    },
    [executePipeline, micState, speakReplyString, updateMicLevel],
  );

  const updatePendingAction = useCallback(
    (updated: PendingAction, reread = true) => {
      setPendingAction(updated);
      if (reread) {
        const loc: VoiceLocale =
          storeRef.current.settings.language === 'kn' ? 'kn' : 'hi';
        const spoken = buildPendingSpokenConfirmation(updated, loc);
        speakReplyString(spoken);
      }
    },
    [speakReplyString],
  );

  const confirmPending = useCallback(() => {
    if (!pendingRef.current) return;
    const act = pendingRef.current;
    setPendingAction(null);
    setClarification(null);
    commitActionInternal(act);
  }, [commitActionInternal]);

  const discardPending = useCallback(() => {
    const loc: VoiceLocale =
      storeRef.current.settings.language === 'kn' ? 'kn' : 'hi';
    const tpl = SPOKEN_TEMPLATES[loc];
    setPendingAction(null);
    setClarification(null);
    setAssistantReply({
      id: uid('rep'),
      ts: Date.now(),
      title: storeRef.current.settings.language === 'en' ? 'Discarded' : 'हटाया गया',
      body: tpl.discarded,
      spokenText: tpl.discarded,
      tone: 'neutral',
    });
    speakReplyString(tpl.discarded);
  }, [speakReplyString]);

  const answerClarificationWithCustomer = useCallback(
    (customer: Customer) => {
      executePipeline(customer.name, { fromRealMic: false });
    },
    [executePipeline],
  );

  const confirmCreateProposedCustomer = useCallback(() => {
    executePipeline('haan', { fromRealMic: false });
  }, [executePipeline]);

  const speakArbitrary = useCallback(
    (text: string, localeOverride?: VoiceLocale) => {
      speakReplyString(text, { localeOverride });
    },
    [speakReplyString],
  );

  const clearLearnedCorrections = useCallback(() => {
    setStore((prev) => ({
      ...prev,
      learnedCorrections: [],
      customers: prev.customers.map((c) => ({
        ...c,
        aliases: c.aliases.filter((alias) =>
          !prev.learnedCorrections.some(
            (entry) => entry.right === c.name && entry.wrong === alias,
          ),
        ),
      })),
    }));
    pushToast({ message: 'Learned name corrections cleared', tone: 'info' });
  }, [pushToast]);

  const testMicrophone = useCallback(
    async (): Promise<{ ok: boolean; text?: string; latencyMs?: number; engine: string }> => {
      await refreshSpeechEngine();
      if (!canCaptureSpeech()) {
        return { ok: false, engine: getEngineLabel() };
      }
      const current = storeRef.current;
      return new Promise((resolve) => {
        let settled = false;
        const finish = (value: { ok: boolean; text?: string; latencyMs?: number; engine: string }) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        startSpeechCapture(
          current.settings.voiceLocale === 'kn' ? 'kn' : 'hi',
          {
            onFinal: (text, meta) =>
              finish({
                ok: true,
                text: sanitizeTranscript(text),
                latencyMs: meta?.latencyMs,
                engine: meta?.engine ?? getEngineLabel(),
              }),
            onError: () => finish({ ok: false, engine: getEngineLabel() }),
            onEngine: (label) => setSpeechEngineLabel(label),
          },
          { vocabulary: [], maxWaitMs: 6000 },
        );
      });
    },
    [],
  );

  const clearPendingNavigation = useCallback(() => {
    setPendingNavigation(null);
  }, []);

  const clearStartReminderQueue = useCallback(() => {
    setStartReminderQueue(false);
  }, []);

  const value: LedgerContextValue = {
    store,
    metrics,
    isOnline,
    t,
    uiLanguage,
    voiceLocale,
    setLanguage,
    updateSettings,
    loginWithPhone,
    startDemoShop,
    completeOnboarding,
    logout,
    completeTour,
    addCustomer,
    updateCustomer,
    recordManualTransaction,
    recordManualAdjustment,
    undoLatest,
    markReminderSent,
    loadSampleData,
    replaceFromBackup,
    resetAllData,
    toasts,
    pushToast,
    dismissToast,
    micState,
    micLevel,
    liveTranscript,
    pendingAction,
    clarification,
    assistantReply,
    voiceSheetOpen,
    setVoiceSheetOpen,
    preselectedCustomerId,
    setPreselectedCustomerId,
    speechUnavailable,
    voiceMissingNotice,
    speechEngineLabel,
    sttLatencyMs,
    consecutiveFailures,
    learnedCorrectionsCount: store.learnedCorrections.length,
    clearLearnedCorrections,
    devTraces,
    toggleMic,
    runUtterance,
    updatePendingAction,
    confirmPending,
    discardPending,
    answerClarificationWithCustomer,
    confirmCreateProposedCustomer,
    speakArbitrary,
    testMicrophone,
    helpSheetOpen,
    setHelpSheetOpen,
    activeReminderCustomerId,
    setActiveReminderCustomerId,
    startReminderQueue,
    clearStartReminderQueue,
    pendingNavigation,
    clearPendingNavigation,
  };

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error('useLedger must be used inside LedgerProvider');
  }
  return ctx;
}
