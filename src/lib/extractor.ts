/**
 * Transcript -> intent. Tries the backend LLM extractor (/api/extract) when
 * Fast mode is off, and silently falls back to the deterministic rule parser on
 * any error, timeout, invalid JSON or low confidence. Money is never computed
 * by the model; amounts are only copied from the transcript.
 */

import type { IntentKind, ParsedIntent, UILanguage, VoiceLocale } from '@/types/ledger';
import { parseUtterance } from '@/voice/ruleParser';

export interface ExtractorContext {
  voiceLocale: VoiceLocale;
  uiLanguage: UILanguage;
  knownCustomers?: string[];
  hasPending?: boolean;
  lastConfirmed?: string;
  fastMode?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const INTENT_MAP: Record<string, IntentKind> = {
  record_writeoff: 'writeoff', correct: 'correction', cancel_last: 'undo',
  query_balance: 'ask_balance', query_daily_total: 'ask_today_total',
  query_summary: 'ask_period_summary', query_top_dues: 'ask_top_dues',
  query_outstanding: 'ask_total_outstanding', query_overdue: 'ask_reminders',
  query_reminders: 'ask_reminders', query_last_payment: 'ask_last_payment',
  add_customer: 'add_customer', set_phone: 'set_phone',
  set_customer_language: 'set_customer_language', prepare_reminder: 'prepare_reminder',
  prepare_all_reminders: 'prepare_all_reminders', mark_reminder_sent: 'mark_reminder_sent',
  navigate: 'navigate', open_customer: 'ask_customer_history',
  switch_language: 'switch_language', repeat: 'repeat', help: 'help', stop: 'stop',
  daily_brief: 'daily_brief', confirm_yes: 'confirm_yes', confirm_no: 'confirm_no',
  pick_option: 'pick_option', unknown: 'unknown',
};

const VIEW_ROUTES: Record<string, string> = {
  home: '/app/home', customers: '/app/customers', activity: '/app/activity',
  remind: '/app/remind', insights: '/app/insights', settings: '/app/settings',
};

function mapExtraction(extraction: any, transcript: string): ParsedIntent | null {
  const confidence = extraction?.confidence;
  if (!confidence || typeof confidence.intent !== 'number' || confidence.intent < 0.6) return null;
  if (extraction.customer && confidence.customer < 0.6) return null;
  if (extraction.amountRupees !== null && extraction.amountRupees !== undefined && confidence.amount < 0.6) return null;

  let kind: IntentKind;
  if (extraction.intent === 'record_sale') {
    const paid = extraction.paidNowRupees;
    kind = paid ? 'part_payment_sale' : extraction.paymentType === 'cash' ? 'cash_sale' : 'credit_sale';
  } else if (extraction.intent === 'record_payment') {
    kind = 'payment';
  } else {
    kind = INTENT_MAP[String(extraction.intent)] ?? 'unknown';
  }

  const correction = extraction.correction;
  const secondCustomerQuery =
    kind === 'correction' && correction?.field === 'customer' ? String(correction.value ?? '') : undefined;

  const items = Array.isArray(extraction.items)
    ? extraction.items
        .filter((item: any) => item && typeof item.name === 'string')
        .map((item: any) => ({
          name: item.name,
          qty: typeof item.qty === 'number' ? item.qty : undefined,
          unit: typeof item.unit === 'string' ? item.unit : undefined,
        }))
    : [];

  return {
    kind,
    rawText: transcript,
    customerQuery: typeof extraction.customer === 'string' ? extraction.customer : undefined,
    secondCustomerQuery,
    amountRupees: typeof extraction.amountRupees === 'number' ? extraction.amountRupees : undefined,
    paidNowRupees: typeof extraction.paidNowRupees === 'number' ? extraction.paidNowRupees : undefined,
    isFullPayment: Boolean(extraction.settleFull),
    items,
    uncertainFields: [],
    targetRoute: extraction.view ? VIEW_ROUTES[String(extraction.view)] : undefined,
    targetLanguage: extraction.targetLanguage === 'kn' || extraction.targetLanguage === 'hi'
      ? extraction.targetLanguage
      : undefined,
    targetCustomerLanguage: extraction.targetLanguage === 'kn' || extraction.targetLanguage === 'hi'
      ? extraction.targetLanguage
      : undefined,
    limit: typeof extraction.limit === 'number' ? extraction.limit : undefined,
    phoneDigits: typeof extraction.phoneDigits === 'string' ? extraction.phoneDigits : undefined,
    period: ['today', 'yesterday', 'this_week', 'this_month'].includes(String(extraction.period))
      ? extraction.period as ParsedIntent['period']
      : undefined,
    pickIndex: typeof extraction.pickIndex === 'number' ? extraction.pickIndex : undefined,
    source: 'AI',
    confidence: {
      intent: confidence.intent,
      customer: typeof confidence.customer === 'number' ? confidence.customer : 0,
      amount: typeof confidence.amount === 'number' ? confidence.amount : 0,
    },
  };
}

export async function extractIntent(
  transcript: string,
  ctx: ExtractorContext,
): Promise<ParsedIntent> {
  const offline = () => ({
    ...parseUtterance(transcript),
    source: 'Rules' as const,
  });

  if (ctx.fastMode !== false) return offline();

  try {
    const fetchImpl = ctx.fetchImpl ?? globalThis.fetch;
    const response = await fetchImpl('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript,
        language: ctx.voiceLocale,
        context: {
          knownCustomers: (ctx.knownCustomers ?? []).slice(0, 50),
          hasPending: ctx.hasPending ?? false,
          lastConfirmed: ctx.lastConfirmed ?? '',
        },
      }),
      signal: AbortSignal.timeout(ctx.timeoutMs ?? 6000),
    });
    if (!response.ok) return offline();
    const json = await response.json();
    if (json?.error) return offline();
    return mapExtraction(json, transcript) ?? offline();
  } catch {
    // Network down, timeout or malformed JSON: never lose the utterance.
    return offline();
  }
}
