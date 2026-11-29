/**
 * zod validation of the optional LLM intent extractor's JSON output.
 * Ported from v1's src/core/intents.ts. The browser app itself uses the
 * deterministic rule parser; this schema only guards the /api/extract edge.
 */

import { z } from 'zod';

export const INTENT_NAMES = [
  'record_sale', 'record_payment', 'record_writeoff', 'correct', 'cancel_last',
  'query_balance', 'query_history', 'query_summary', 'query_top_dues', 'query_outstanding',
  'query_overdue', 'query_last_payment', 'add_customer', 'set_phone', 'set_customer_language',
  'prepare_reminder', 'prepare_all_reminders', 'mark_reminder_sent', 'navigate', 'open_customer',
  'switch_language', 'repeat', 'help', 'stop', 'daily_brief', 'confirm_yes', 'confirm_no',
  'pick_option', 'provide_amount', 'provide_customer', 'unknown',
  'query_daily_total', 'query_reminders',
] as const;

export const extractionSchema = z.strictObject({
  intent: z.enum(INTENT_NAMES),
  customer: z.string().nullable(),
  items: z.array(z.strictObject({
    name: z.string(),
    qty: z.number().nullable(),
    unit: z.string().nullable(),
  })),
  amountRupees: z.number().nullable(),
  paidNowRupees: z.number().nullable().optional(),
  paymentType: z.enum(['credit', 'cash']).nullable(),
  settleFull: z.boolean().optional(),
  correction: z.strictObject({
    field: z.enum(['amount', 'item_qty', 'item_name', 'customer', 'type']),
    itemName: z.string().optional(),
    value: z.union([z.string(), z.number()]),
  }).nullable(),
  cancelTarget: z.enum(['last', 'last_for_customer']).nullable().optional(),
  period: z.enum(['today', 'yesterday', 'this_week', 'this_month']).nullable().optional(),
  limit: z.number().nullable().optional(),
  daysThreshold: z.number().nullable().optional(),
  phoneDigits: z.string().nullable().optional(),
  targetLanguage: z.enum(['hi', 'kn']).nullable().optional(),
  view: z.enum(['home', 'customers', 'activity', 'remind', 'insights', 'settings']).nullable().optional(),
  pickIndex: z.number().nullable(),
  confidence: z.strictObject({
    intent: z.number().min(0).max(1),
    customer: z.number().min(0).max(1),
    amount: z.number().min(0).max(1),
  }),
});

export type Extraction = z.infer<typeof extractionSchema>;
