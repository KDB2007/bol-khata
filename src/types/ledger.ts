export type UILanguage = 'en' | 'hi' | 'kn';
export type VoiceLocale = 'hi' | 'kn';
export type SpeechEngine = 'auto' | 'server' | 'browser';

/** Deterministic name rewrites learned from spoken corrections (never money). */
export interface LearnedCorrection {
  wrong: string;
  right: string;
  createdAt: number;
}
export type ShopType = 'kirana' | 'vegetables' | 'tea_stall' | 'tailor' | 'other';
export type TextSize = 'normal' | 'large' | 'xl';

export interface Customer {
  id: string;
  name: string;
  aliases: string[];
  language: VoiceLocale;
  phone?: string;
  createdAt: number;
}

export type LedgerEventType = 'sale' | 'payment' | 'adjustment' | 'reversal' | 'writeoff';
export type SalePaymentKind = 'credit' | 'cash';

export interface EventItem {
  name: string;
  qty?: number;
  unit?: string;
}

export interface LedgerEvent {
  id: string;
  ts: number;
  type: LedgerEventType;
  customerId?: string; // Optional for walk-in cash sales
  payment?: SalePaymentKind;
  amountPaise: number;
  items?: EventItem[];
  deltaPaise: number;
  targetEventId?: string;
  groupId?: string;
  spokenText?: string;
  note?: string;
  /** v1 idempotency guard: retries must never double-commit. */
  idempotencyKey?: string;
  /** Historical base of an adjustment, needed by ledger verification. */
  baseAmountPaise?: number;
}

export interface ReminderLog {
  id: string;
  ts: number;
  customerId: string;
  overduePaise: number;
  channel?: 'whatsapp' | 'voice' | 'manual';
}

export interface Settings {
  language: UILanguage;
  voiceLocale: VoiceLocale;
  shopName: string;
  ownerName: string;
  shopType: ShopType;
  upiId?: string;
  speakReplies: boolean;
  speechRate: number;
  textSize: TextSize;
  dailyBriefOnOpen: boolean;
  fastMode: boolean;
  keepTranscripts: boolean;
  devPanel: boolean;
  typedBox: boolean;
  sttEngine: SpeechEngine;
  lastExportAt?: number;
}

export interface UserSession {
  phone: string;
  onboarded: boolean;
  isDemo?: boolean;
}

export interface PersistedStoreV1 {
  version: 1;
  customers: Customer[];
  events: LedgerEvent[];
  reminderLogs: ReminderLog[];
  settings: Settings;
  user: UserSession | null;
  onboardedPhones: Record<string, { shopName?: string; ownerName?: string; shopType?: ShopType; upiId?: string }>;
  tourCompleted: boolean;
  learnedCorrections: LearnedCorrection[];
}

export interface CustomerAging {
  customerId: string;
  balancePaise: number;
  advancePaise: number;
  bucket0to30Paise: number;
  bucket31to60Paise: number;
  bucket61PlusPaise: number;
  overduePaise: number;
  oldestOverdueDays: number;
  lastActivityTs?: number;
  lastPaymentTs?: number;
  lastPaymentPaise?: number;
  totalCreditExtendedPaise: number;
  creditSaleCount: number;
  avgCreditSalePaise: number;
  avgRepaymentDays: number | null;
}

export type MicState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type IntentKind =
  | 'credit_sale'
  | 'cash_sale'
  | 'part_payment_sale'
  | 'payment'
  | 'writeoff'
  | 'correction'
  | 'undo'
  | 'confirm_yes'
  | 'confirm_no'
  | 'ask_balance'
  | 'ask_today_total'
  | 'ask_top_dues'
  | 'ask_total_outstanding'
  | 'ask_reminders'
  | 'ask_customer_history'
  | 'ask_last_payment'
  | 'ask_period_summary'
  | 'daily_brief'
  | 'add_customer'
  | 'set_phone'
  | 'set_customer_language'
  | 'mark_reminder_sent'
  | 'prepare_reminder'
  | 'prepare_all_reminders'
  | 'open_customer'
  | 'provide_amount'
  | 'provide_customer'
  | 'pick_option'
  | 'navigate'
  | 'switch_language'
  | 'help'
  | 'repeat'
  | 'stop'
  | 'unknown';

export interface ParsedIntent {
  kind: IntentKind;
  rawText: string;
  customerQuery?: string;
  secondCustomerQuery?: string; // e.g. "Ramesh nahi, Rakesh"
  amountRupees?: number;
  paidNowRupees?: number; // for part-payment sale
  isFullPayment?: boolean; // "poora chuka diya"
  items: EventItem[];
  uncertainFields: ('customer' | 'amount' | 'items' | 'type')[];
  targetRoute?: string;
  targetLanguage?: UILanguage;
  /** v1 parity: query metadata and extractor provenance. */
  period?: 'today' | 'yesterday' | 'this_week' | 'this_month';
  limit?: number;
  daysThreshold?: number;
  phoneDigits?: string;
  targetCustomerLanguage?: VoiceLocale;
  pickIndex?: number;
  source?: 'AI' | 'Rules';
  confidence?: { intent: number; customer: number; amount: number };
}

export type CustomerMatchStatus = 'exact' | 'similar' | 'new' | 'walkin';

export interface ValidationWarning {
  kind: 'overdue_heads_up' | 'unusual_amount' | 'duplicate_warning' | 'overpayment';
  message: string;
  spokenMessage: string;
}

export interface PendingAction {
  id: string;
  kind:
    | 'credit_sale'
    | 'cash_sale'
    | 'part_payment_sale'
    | 'payment'
    | 'adjustment'
    | 'undo'
    | 'writeoff'
    | 'add_customer';
  transcript: string;
  customerId?: string;
  customerName?: string;
  customerMatchStatus: CustomerMatchStatus;
  amountPaise: number;
  paidNowPaise?: number;
  items: EventItem[];
  targetEventIds?: string[]; // for undo or adjustment
  uncertainFields: ('customer' | 'amount' | 'items' | 'type')[];
  warnings: ValidationWarning[];
  requiresSlowRead?: boolean;
  /** v1 parity: duplicate/overpayment warnings need a second explicit "haan". */
  requiresSecondConfirm?: boolean;
  unclearAttempts: number;
}

export interface DialogueClarification {
  kind: 'disambiguate_customer' | 'confirm_new_customer' | 'ask_amount' | 'ask_customer'
    | 'confirm_phone' | 'confirm_stop';
  promptText: string;
  spokenText: string;
  candidates?: Customer[];
  proposedCustomerName?: string;
  draftIntent: ParsedIntent;
}

export interface AssistantReplyCard {
  id: string;
  ts: number;
  title: string;
  body: string;
  spokenText: string;
  tone: 'neutral' | 'success' | 'warning' | 'error';
  suggestions?: string[];
}

export interface DevTraceEntry {
  id: string;
  ts: number;
  transcript: string;
  intent: ParsedIntent;
  validationNotes: string[];
  pendingSummary?: string;
  committedEventIds?: string[];
}
