import {
  fillTemplate,
  SPOKEN_TEMPLATES,
  TRY_SAYING_HOME,
} from '@/i18n/translations';
import {
  computeCustomerAging,
  computeDashboardMetrics,
  formatItemsList,
  getEffectiveEventDelta,
  getLatestUndoableGroup,
  PERIOD_LABELS,
  periodTotals,
} from '@/lib/ledgerEngine';
import { extractIntent } from '@/lib/extractor';
import { formatINR, formatSpokenRupees, rupeesToPaise } from '@/lib/money';
import { resolveCustomerByName } from '@/lib/transliterate';
import type {
  AssistantReplyCard,
  Customer,
  DialogueClarification,
  LedgerEvent,
  ParsedIntent,
  PendingAction,
  UILanguage,
  ValidationWarning,
  VoiceLocale,
} from '@/types/ledger';
import { parseUtterance } from './ruleParser';
import { replaceSpokenNumbersWithDigits } from './spokenNumbers';

export interface DialogueContextInput {
  customers: Customer[];
  events: LedgerEvent[];
  voiceLocale: VoiceLocale;
  uiLanguage: UILanguage;
  pending: PendingAction | null;
  clarification: DialogueClarification | null;
  preselectedCustomerId?: string;
  nowTs?: number;
  fastMode?: boolean;
  lastConfirmed?: string;
}

export interface DialogueStepOutcome {
  intent: ParsedIntent;
  validationNotes: string[];
  nextPending: PendingAction | null;
  nextClarification: DialogueClarification | null;
  reply?: AssistantReplyCard;
  commitAction?: PendingAction;
  createCustomerImmediate?: { name: string; continueWithIntent?: ParsedIntent };
  navigateTo?: string;
  openReminderForCustomerId?: string;
  switchLanguageTo?: UILanguage;
  openHelp?: boolean;
  repeatLast?: boolean;
  stopAudio?: boolean;
  shouldAutoListenFollowUp?: boolean;
  /** v1 parity side effects, applied by LedgerContext. */
  setPhone?: { customerId: string; phone: string };
  setCustomerLanguage?: { customerId: string; language: VoiceLocale };
  markReminderSent?: { customerId: string; overduePaise: number };
  prepareAllReminders?: boolean;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function processUtteranceInContext(
  rawTranscript: string,
  ctx: DialogueContextInput,
): Promise<DialogueStepOutcome> {
  const nowTs = ctx.nowTs ?? Date.now();
  const tpl = SPOKEN_TEMPLATES[ctx.voiceLocale];
  const notes: string[] = [];

  // 1. Handle active clarification prompts ("Ramesh or Rakesh?", "New customer Anil?", "How many rupees?", "For whom?")
  if (ctx.clarification) {
    const cl = ctx.clarification;
    const parsedReply = parseUtterance(rawTranscript);

    if (parsedReply.kind === 'confirm_no') {
      notes.push('User cancelled clarification prompt.');
      return {
        intent: parsedReply,
        validationNotes: notes,
        nextPending: null,
        nextClarification: null,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: ctx.uiLanguage === 'kn' ? 'ರದ್ದುಮಾಡಲಾಗಿದೆ' : ctx.uiLanguage === 'hi' ? 'रद्द किया गया' : 'Cancelled',
          body: tpl.discarded,
          spokenText: tpl.discarded,
          tone: 'neutral',
        },
      };
    }

    if (cl.kind === 'disambiguate_customer' && cl.candidates) {
      const resolved = resolveCustomerByName(rawTranscript, cl.candidates);
      const picked =
        resolved.customer ??
        cl.candidates.find((c) => rawTranscript.toLowerCase().includes(c.name.toLowerCase()));
      if (picked) {
        notes.push(`Disambiguated customer -> ${picked.name}`);
        const merged: ParsedIntent = {
          ...cl.draftIntent,
          customerQuery: picked.name,
        };
        return evaluateFreshIntent(merged, ctx, notes);
      }
    }

    if (cl.kind === 'confirm_new_customer' && cl.proposedCustomerName) {
      if (parsedReply.kind === 'confirm_yes') {
        notes.push(`Confirmed creating new customer: ${cl.proposedCustomerName}`);
        return {
          intent: parsedReply,
          validationNotes: notes,
          nextPending: null,
          nextClarification: null,
          createCustomerImmediate: {
            name: cl.proposedCustomerName,
            continueWithIntent: cl.draftIntent,
          },
        };
      }
    }

    if (cl.kind === 'ask_amount') {
      const digitsText = replaceSpokenNumbersWithDigits(rawTranscript);
      const numMatch = digitsText.match(/\b(\d+(?:\.\d+)?)\b/);
      if (numMatch) {
        const amount = Number(numMatch[1]);
        notes.push(`Filled missing amount: ₹${amount}`);
        const merged: ParsedIntent = {
          ...cl.draftIntent,
          amountRupees: amount,
          uncertainFields: cl.draftIntent.uncertainFields.filter((f) => f !== 'amount'),
        };
        return evaluateFreshIntent(merged, ctx, notes);
      }
    }

    if (cl.kind === 'ask_customer') {
      const cleanedName = rawTranscript.replace(/[.,!?।]/g, '').trim();
      if (cleanedName) {
        notes.push(`Filled missing customer: ${cleanedName}`);
        const merged: ParsedIntent = {
          ...cl.draftIntent,
          customerQuery: cleanedName,
          uncertainFields: cl.draftIntent.uncertainFields.filter((f) => f !== 'customer'),
        };
        return evaluateFreshIntent(merged, ctx, notes);
      }
    }
  }

  const intent = await extractIntent(rawTranscript, {
    voiceLocale: ctx.voiceLocale,
    uiLanguage: ctx.uiLanguage,
    knownCustomers: ctx.customers.map((c) => c.name),
    hasPending: Boolean(ctx.pending || ctx.clarification),
    lastConfirmed: ctx.lastConfirmed,
    fastMode: ctx.fastMode,
  });

  // 2. Utility commands (stop, repeat, help, switch_language)
  if (intent.kind === 'stop') {
    if (ctx.pending) {
      notes.push('Stop requested with a pending entry — asking for confirmation first.');
      return {
        intent,
        validationNotes: notes,
        nextPending: ctx.pending,
        nextClarification: ctx.clarification,
        shouldAutoListenFollowUp: true,
        reply: {
          id: makeId('rep'), ts: nowTs,
          title: ctx.uiLanguage === 'en' ? 'Confirm first' : 'पहले पक्का करें',
          body: tpl.confirm_or_discard_first,
          spokenText: tpl.confirm_or_discard_first,
          tone: 'warning',
        },
      };
    }
    return {
      intent,
      validationNotes: ['Stop audio requested'],
      nextPending: ctx.pending,
      nextClarification: ctx.clarification,
      stopAudio: true,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Stopped' : 'रोक दिया',
        body: tpl.stopped, spokenText: tpl.stopped, tone: 'neutral',
      },
    };
  }
  if (intent.kind === 'repeat') {
    return {
      intent,
      validationNotes: ['Repeat last reply requested'],
      nextPending: ctx.pending,
      nextClarification: ctx.clarification,
      repeatLast: true,
    };
  }
  if (intent.kind === 'help') {
    return {
      intent,
      validationNotes: ['Open Help requested'],
      nextPending: ctx.pending,
      nextClarification: null,
      openHelp: true,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Help' : 'मदद',
        body: ctx.uiLanguage === 'en'
          ? `Try: “${TRY_SAYING_HOME[ctx.uiLanguage][0]}”. Full help list opened.`
          : tpl.help_spoken,
        spokenText: tpl.help_spoken, tone: 'neutral',
      },
    };
  }
  if (intent.kind === 'switch_language' && intent.targetLanguage) {
    return {
      intent,
      validationNotes: [`Switch language -> ${intent.targetLanguage}`],
      nextPending: ctx.pending,
      nextClarification: null,
      switchLanguageTo: intent.targetLanguage,
    };
  }

  // 3. Handle Pending Confirmation ("haan", "nahi", or inline correction!)
  if (ctx.pending) {
    if (intent.kind === 'confirm_yes') {
      if (ctx.pending.requiresSecondConfirm) {
        const warning = ctx.pending.warnings.find(
          (w) => w.kind === 'overpayment' || w.kind === 'duplicate_warning',
        );
        const spoken = warning?.spokenMessage ?? tpl.unusual_amount.replace('{amount}', formatSpokenRupees(ctx.pending.amountPaise));
        notes.push('Warning gate: waiting for a second explicit confirmation.');
        return {
          intent,
          validationNotes: notes,
          nextPending: { ...ctx.pending, requiresSecondConfirm: false },
          nextClarification: null,
          shouldAutoListenFollowUp: true,
          reply: {
            id: makeId('rep'), ts: nowTs,
            title: ctx.uiLanguage === 'en' ? 'Please confirm again' : 'फिर से पक्का करें',
            body: spoken, spokenText: spoken, tone: 'warning',
          },
        };
      }
      notes.push(`Confirmed pending action (${ctx.pending.kind}).`);
      return {
        intent,
        validationNotes: notes,
        nextPending: null,
        nextClarification: null,
        commitAction: ctx.pending,
      };
    }

    if (intent.kind === 'confirm_no') {
      notes.push('Discarded pending action.');
      return {
        intent,
        validationNotes: notes,
        nextPending: null,
        nextClarification: null,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: ctx.uiLanguage === 'kn' ? 'ಕೈಬಿಡಲಾಗಿದೆ' : ctx.uiLanguage === 'hi' ? 'हटाया गया' : 'Discarded',
          body: tpl.discarded,
          spokenText: tpl.discarded,
          tone: 'neutral',
        },
      };
    }

    if (intent.kind === 'correction') {
      return applyCorrectionToPending(intent, ctx.pending, ctx, notes);
    }

    // If user asks a standalone question or starts a clear new command while something is pending,
    // only treat `unknown` as an unclear confirmation attempt!
    if (intent.kind === 'unknown') {
      if (ctx.pending.unclearAttempts === 0) {
        notes.push('Unclear confirmation (attempt 1) — asking once more.');
        const updatedPending: PendingAction = {
          ...ctx.pending,
          unclearAttempts: 1,
        };
        const spoken = buildPendingSpokenConfirmation(updatedPending, ctx.voiceLocale);
        return {
          intent,
          validationNotes: notes,
          nextPending: updatedPending,
          nextClarification: null,
          shouldAutoListenFollowUp: true,
          reply: {
            id: makeId('rep'),
            ts: nowTs,
            title: ctx.uiLanguage === 'kn' ? 'ದಯವಿಟ್ಟು ದೃಢೀಕರಿಸಿ' : ctx.uiLanguage === 'hi' ? 'कृपया हाँ या नहीं कहें' : 'Please confirm Yes or No',
            body: spoken,
            spokenText: spoken,
            tone: 'warning',
          },
        };
      } else {
        notes.push('Second unclear confirmation — discarding pending entry.');
        return {
          intent,
          validationNotes: notes,
          nextPending: null,
          nextClarification: null,
          reply: {
            id: makeId('rep'),
            ts: nowTs,
            title: ctx.uiLanguage === 'kn' ? 'ಕೈಬಿಡಲಾಗಿದೆ' : ctx.uiLanguage === 'hi' ? 'प्रविष्टि हटाई गई' : 'Entry discarded',
            body: tpl.discarded,
            spokenText: tpl.discarded,
            tone: 'neutral',
          },
        };
      }
    }
  }

  // 4. "haan" or "nahi" when nothing is pending -> politely ignore
  if (intent.kind === 'confirm_yes' || intent.kind === 'confirm_no') {
    notes.push('Confirmation word spoken with no pending entry — politely ignored.');
    return {
      intent,
      validationNotes: notes,
      nextPending: null,
      nextClarification: null,
    };
  }

  // 5. Evaluate fresh command or question
  return evaluateFreshIntent(intent, ctx, notes);
}

function evaluateFreshIntent(
  intent: ParsedIntent,
  ctx: DialogueContextInput,
  notes: string[],
): DialogueStepOutcome {
  const nowTs = ctx.nowTs ?? Date.now();
  const tpl = SPOKEN_TEMPLATES[ctx.voiceLocale];

  // Preselected customer fallback (e.g. opened voice assistant from Customer Detail page)
  if (!intent.customerQuery && ctx.preselectedCustomerId) {
    const pre = ctx.customers.find((c) => c.id === ctx.preselectedCustomerId);
    if (pre && (intent.kind === 'credit_sale' || intent.kind === 'cash_sale' || intent.kind === 'payment' || intent.kind === 'part_payment_sale')) {
      intent = {
        ...intent,
        customerQuery: pre.name,
        uncertainFields: intent.uncertainFields.filter((f) => f !== 'customer'),
      };
      notes.push(`Used preselected customer: ${pre.name}`);
    }
  }

  const resolveForAction = (): { customer?: Customer; outcome?: DialogueStepOutcome } => {
    if (!intent.customerQuery) return { outcome: promptForCustomer(intent, ctx, notes) };
    const res = resolveCustomerByName(intent.customerQuery, ctx.customers);
    if (res.kind === 'ambiguous' && res.candidates) {
      return { outcome: promptDisambiguation(intent, res.candidates, ctx, notes) };
    }
    if (!res.customer) {
      const msg =
        ctx.uiLanguage === 'en'
          ? `Could not find customer "${intent.customerQuery}".`
          : fillTemplate(tpl.ask_new_customer, { customer: intent.customerQuery });
      return {
        outcome: {
          intent,
          validationNotes: [`Customer not found: ${intent.customerQuery}`],
          nextPending: null,
          nextClarification: null,
          reply: {
            id: makeId('rep'), ts: nowTs, title: intent.customerQuery,
            body: msg, spokenText: msg, tone: 'warning',
          },
        },
      };
    }
    return { customer: res.customer };
  };

  // Read-only Queries & Navigation
  if (intent.kind === 'ask_today_total') {
    const metrics = computeDashboardMetrics(ctx.customers, ctx.events, nowTs);
    const spoken = fillTemplate(tpl.daily_total, {
      total: formatSpokenRupees(metrics.todaySalesPaise),
      credit: formatSpokenRupees(metrics.todayCreditSalesPaise),
      cash: formatSpokenRupees(metrics.todayCashSalesPaise),
      collected: formatSpokenRupees(metrics.todayCollectionsPaise),
    });
    const body =
      ctx.uiLanguage === 'en'
        ? `Today's sales: ${formatINR(metrics.todaySalesPaise)} (${formatINR(metrics.todayCreditSalesPaise)} credit, ${formatINR(metrics.todayCashSalesPaise)} cash). Collected: ${formatINR(metrics.todayCollectionsPaise)}.`
        : spoken;
    notes.push('Answered ask_today_total.');
    return {
      intent,
      validationNotes: notes,
      nextPending: null,
      nextClarification: null,
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: ctx.uiLanguage === 'kn' ? 'ಇಂದಿನ ವಹಿವಾಟು' : ctx.uiLanguage === 'hi' ? 'आज का कुल हिसाब' : "Today's Summary",
        body,
        spokenText: spoken,
        tone: 'neutral',
      },
    };
  }

  if (intent.kind === 'ask_total_outstanding') {
    const metrics = computeDashboardMetrics(ctx.customers, ctx.events, nowTs);
    const spoken = fillTemplate(tpl.total_outstanding, {
      amount: formatSpokenRupees(metrics.totalOutstandingPaise),
      count: metrics.customersWithDuesCount,
    });
    const body =
      ctx.uiLanguage === 'en'
        ? `Total outstanding is ${formatINR(metrics.totalOutstandingPaise)} across ${metrics.customersWithDuesCount} customers.`
        : spoken;
    return {
      intent,
      validationNotes: ['Answered ask_total_outstanding.'],
      nextPending: null,
      nextClarification: null,
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: ctx.uiLanguage === 'kn' ? 'ಒಟ್ಟು ಬಾಕಿ' : ctx.uiLanguage === 'hi' ? 'कुल बाकी' : 'Total Outstanding',
        body,
        spokenText: spoken,
        tone: 'neutral',
      },
    };
  }

  if (intent.kind === 'ask_top_dues') {
    const metrics = computeDashboardMetrics(ctx.customers, ctx.events, nowTs);
    const top3 = ctx.customers
      .map((c) => ({ c, balance: metrics.agingByCustomer.get(c.id)?.balancePaise ?? 0 }))
      .filter((x) => x.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 3);

    const listSpoken =
      top3.length > 0
        ? top3.map((x) => `${x.c.name} ${formatSpokenRupees(x.balance)}`).join(', ')
        : '0';
    const listDisplay =
      top3.length > 0
        ? top3.map((x) => `${x.c.name} (${formatINR(x.balance)})`).join(' • ')
        : ctx.uiLanguage === 'en'
          ? 'No outstanding dues.'
          : tpl.no_reminders;
    const spoken = fillTemplate(tpl.top_dues, { list: listSpoken });
    return {
      intent,
      validationNotes: ['Answered ask_top_dues.'],
      nextPending: null,
      nextClarification: null,
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: ctx.uiLanguage === 'kn' ? 'ಅತಿ ಹೆಚ್ಚು ಬಾಕಿ' : ctx.uiLanguage === 'hi' ? 'सबसे ज़्यादा बाकी' : 'Top Dues',
        body: listDisplay,
        spokenText: spoken,
        tone: 'neutral',
      },
    };
  }

  if (intent.kind === 'ask_reminders') {
    const metrics = computeDashboardMetrics(ctx.customers, ctx.events, nowTs);
    const overdueList = ctx.customers
      .map((c) => ({ c, overdue: metrics.agingByCustomer.get(c.id)?.overduePaise ?? 0 }))
      .filter((x) => x.overdue > 0)
      .sort((a, b) => b.overdue - a.overdue);

    if (overdueList.length === 0) {
      return {
        intent,
        validationNotes: ['No overdue customers.'],
        nextPending: null,
        nextClarification: null,
        navigateTo: '/app/remind',
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: ctx.uiLanguage === 'kn' ? 'ನೆನಪಿಸಿ' : ctx.uiLanguage === 'hi' ? 'याद दिलाएँ' : 'Reminders',
          body: tpl.no_reminders,
          spokenText: tpl.no_reminders,
          tone: 'success',
        },
      };
    }

    const names = overdueList.map((x) => x.c.name).join(', ');
    const spoken = fillTemplate(tpl.reminders_list, {
      count: overdueList.length,
      names,
    });
    const body =
      ctx.uiLanguage === 'en'
        ? `${overdueList.length} customers to remind: ${overdueList.map((x) => `${x.c.name} (${formatINR(x.overdue)})`).join(', ')}.`
        : spoken;

    return {
      intent,
      validationNotes: [`Overdue count: ${overdueList.length}`],
      nextPending: null,
      nextClarification: null,
      navigateTo: '/app/remind',
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: ctx.uiLanguage === 'kn' ? 'ನೆನಪಿಸಬೇಕಾದವರು' : ctx.uiLanguage === 'hi' ? 'याद दिलाने की सूची' : 'Customers to Remind',
        body,
        spokenText: spoken,
        tone: 'warning',
      },
    };
  }

  if (intent.kind === 'navigate' && intent.targetRoute) {
    return {
      intent,
      validationNotes: [`Navigate to ${intent.targetRoute}`],
      nextPending: null,
      nextClarification: null,
      navigateTo: intent.targetRoute,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Opening' : 'खोल रहा हूँ',
        body: fillTemplate(tpl.view_opened, {
          view: intent.targetRoute.split('/').pop() ?? 'home',
        }),
        spokenText: fillTemplate(tpl.view_opened, {
          view: intent.targetRoute.split('/').pop() ?? 'home',
        }),
        tone: 'neutral',
      },
    };
  }

  if (intent.kind === 'ask_balance' || intent.kind === 'ask_customer_history' || intent.kind === 'prepare_reminder') {
    if (!intent.customerQuery) {
      return promptForCustomer(intent, ctx, notes);
    }
    const res = resolveCustomerByName(intent.customerQuery, ctx.customers);
    if (res.kind === 'ambiguous' && res.candidates) {
      return promptDisambiguation(intent, res.candidates, ctx, notes);
    }
    if (!res.customer) {
      const msg =
        ctx.uiLanguage === 'en'
          ? `Could not find customer "${intent.customerQuery}".`
          : fillTemplate(tpl.ask_new_customer, { customer: intent.customerQuery });
      return {
        intent,
        validationNotes: [`Customer not found: ${intent.customerQuery}`],
        nextPending: null,
        nextClarification: null,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: intent.customerQuery,
          body: msg,
          spokenText: msg,
          tone: 'warning',
        },
      };
    }

    const customer = res.customer;
    if (intent.kind === 'ask_customer_history' && intent.limit) {
      const recent = ctx.events
        .filter((e) => e.customerId === customer.id && e.type !== 'reversal')
        .sort((a, b) => b.ts - a.ts)
        .slice(0, intent.limit);
      const list = recent.map((e) => {
        const kind = e.type === 'payment' ? 'payment' : e.type === 'writeoff' ? 'writeoff' : 'sale';
        const items = formatItemsList(e.items);
        return `${items ? `${items} ` : ''}${formatSpokenRupees(e.amountPaise)} ${kind}`;
      }).join(', ');
      const spoken = fillTemplate(tpl.history_summary, { count: recent.length, list });
      notes.push(`Spoken history for ${customer.name}: ${recent.length} entries`);
      return {
        intent,
        validationNotes: notes,
        nextPending: null,
        nextClarification: null,
        navigateTo: `/app/customers/${customer.id}`,
        reply: {
          id: makeId('rep'), ts: nowTs, title: customer.name,
          body: ctx.uiLanguage === 'en' ? `Last ${recent.length} entries: ${list}.` : spoken,
          spokenText: spoken, tone: 'neutral',
        },
      };
    }
    if (intent.kind === 'ask_customer_history') {
      const spoken = fillTemplate(tpl.customer_opened, { customer: customer.name });
      return {
        intent,
        validationNotes: [`Open customer detail: ${customer.name}`],
        nextPending: null,
        nextClarification: null,
        navigateTo: `/app/customers/${customer.id}`,
        reply: {
          id: makeId('rep'), ts: nowTs, title: customer.name,
          body: spoken, spokenText: spoken, tone: 'neutral',
        },
      };
    }
    if (intent.kind === 'prepare_reminder') {
      return {
        intent,
        validationNotes: [`Open reminder draft: ${customer.name}`],
        nextPending: null,
        nextClarification: null,
        navigateTo: '/app/remind',
        openReminderForCustomerId: customer.id,
      };
    }

    const aging = computeCustomerAging(customer.id, ctx.events, nowTs);
    const isAdv = aging.balancePaise < 0;
    const spoken = fillTemplate(isAdv ? tpl.balance_advance : tpl.balance, {
      customer: customer.name,
      balance: formatSpokenRupees(Math.abs(aging.balancePaise)),
    });
    const body =
      ctx.uiLanguage === 'en'
        ? isAdv
          ? `${customer.name} has an advance of ${formatINR(Math.abs(aging.balancePaise))}.`
          : `${customer.name}'s total due is ${formatINR(aging.balancePaise)}${aging.overduePaise > 0 ? ` (${formatINR(aging.overduePaise)} overdue for ${aging.oldestOverdueDays} days)` : ''}.`
        : spoken;

    return {
      intent,
      validationNotes: [`Answered balance for ${customer.name}: ${aging.balancePaise} paise`],
      nextPending: null,
      nextClarification: null,
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: customer.name,
        body,
        spokenText: spoken,
        tone: aging.overduePaise > 0 ? 'warning' : 'neutral',
      },
    };
  }

  // Spoken period summary ("is hafte kitna?")
  if (intent.kind === 'ask_period_summary' && intent.period) {
    const totals = periodTotals(intent.period, ctx.events, nowTs);
    const metrics = computeDashboardMetrics(ctx.customers, ctx.events, nowTs);
    const spoken = fillTemplate(tpl.period_summary, {
      period: PERIOD_LABELS[intent.period][ctx.voiceLocale],
      sales: formatSpokenRupees(totals.salesPaise),
      collections: formatSpokenRupees(totals.collectionsPaise),
      outstanding: formatSpokenRupees(metrics.totalOutstandingPaise),
    });
    notes.push(`Answered period summary: ${intent.period}`);
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: PERIOD_LABELS[intent.period][ctx.voiceLocale],
        body: ctx.uiLanguage === 'en'
          ? `${intent.period}: sales ${formatINR(totals.salesPaise)}, collections ${formatINR(totals.collectionsPaise)}.`
          : spoken,
        spokenText: spoken, tone: 'neutral',
      },
    };
  }

  // Spoken daily brief ("aaj ka brief")
  if (intent.kind === 'daily_brief') {
    const metrics = computeDashboardMetrics(ctx.customers, ctx.events, nowTs);
    const spoken = fillTemplate(tpl.daily_brief, {
      overdueCount: metrics.overdueCustomersCount,
      outstanding: formatSpokenRupees(metrics.totalOutstandingPaise),
      yesterday: formatSpokenRupees(metrics.yesterdayCollectionsPaise),
    });
    notes.push('Spoken daily brief delivered.');
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Daily Brief' : 'दैनिक सारांश',
        body: ctx.uiLanguage === 'en'
          ? `${metrics.overdueCustomersCount} overdue customers, ${formatINR(metrics.totalOutstandingPaise)} outstanding, ${formatINR(metrics.yesterdayCollectionsPaise)} collected yesterday.`
          : spoken,
        spokenText: spoken, tone: metrics.overdueCustomersCount > 0 ? 'warning' : 'neutral',
      },
    };
  }

  // Last payment question
  if (intent.kind === 'ask_last_payment') {
    const { customer, outcome } = resolveForAction();
    if (outcome || !customer) return outcome!;
    const aging = computeCustomerAging(customer.id, ctx.events, nowTs);
    if (!aging.lastPaymentTs || aging.lastPaymentPaise === undefined) {
      const spoken = fillTemplate(tpl.no_payment_yet, { customer: customer.name });
      return {
        intent, validationNotes: notes, nextPending: null, nextClarification: null,
        reply: { id: makeId('rep'), ts: nowTs, title: customer.name, body: spoken, spokenText: spoken, tone: 'neutral' },
      };
    }
    const days = Math.floor((nowTs - aging.lastPaymentTs) / (24 * 60 * 60 * 1000));
    const spoken = fillTemplate(tpl.last_payment, {
      customer: customer.name,
      amount: formatSpokenRupees(aging.lastPaymentPaise),
      days,
    });
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      reply: { id: makeId('rep'), ts: nowTs, title: customer.name, body: spoken, spokenText: spoken, tone: 'neutral' },
    };
  }

  // Write-off ("Kiran ka 85 maaf kar do")
  if (intent.kind === 'writeoff') {
    const amountPaise = intent.amountRupees !== undefined ? rupeesToPaise(intent.amountRupees) : 0;
    const { customer, outcome } = resolveForAction();
    if (outcome || !customer) return outcome!;
    if (amountPaise <= 0) {
      return {
        intent, validationNotes: ['Write-off amount missing'], nextPending: null, nextClarification: null,
        reply: {
          id: makeId('rep'), ts: nowTs, title: 'Write-off', body: tpl.ask_amount,
          spokenText: tpl.ask_amount, tone: 'warning',
        },
      };
    }
    const pending: PendingAction = {
      id: makeId('pend'), kind: 'writeoff', transcript: intent.rawText,
      customerId: customer.id, customerName: customer.name, customerMatchStatus: 'exact',
      amountPaise, items: [], uncertainFields: [], warnings: [], unclearAttempts: 0,
    };
    const spoken = fillTemplate(tpl.confirm_writeoff, {
      customer: customer.name, amount: formatSpokenRupees(amountPaise),
    });
    notes.push(`Staged write-off: ${customer.name} ${amountPaise} paise`);
    return {
      intent, validationNotes: notes, nextPending: pending, nextClarification: null,
      shouldAutoListenFollowUp: true,
      reply: { id: makeId('rep'), ts: nowTs, title: 'Write-off', body: spoken, spokenText: spoken, tone: 'warning' },
    };
  }

  // Set customer phone by voice
  if (intent.kind === 'set_phone' && intent.phoneDigits) {
    const { customer, outcome } = resolveForAction();
    if (outcome || !customer) return outcome!;
    notes.push(`Set phone for ${customer.name}`);
    const spoken = fillTemplate(tpl.phone_saved, { customer: customer.name, phone: intent.phoneDigits });
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      setPhone: { customerId: customer.id, phone: intent.phoneDigits },
      reply: { id: makeId('rep'), ts: nowTs, title: customer.name, body: spoken, spokenText: spoken, tone: 'success' },
    };
  }

  // Set per-customer reminder language by voice
  if (intent.kind === 'set_customer_language' && intent.targetCustomerLanguage) {
    const { customer, outcome } = resolveForAction();
    if (outcome || !customer) return outcome!;
    const lang = intent.targetCustomerLanguage;
    const spoken = fillTemplate(tpl.language_switched, {
      customer: customer.name, language: lang === 'kn' ? 'Kannada' : 'Hindi',
    });
    notes.push(`Set customer language: ${customer.name} -> ${lang}`);
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      setCustomerLanguage: { customerId: customer.id, language: lang },
      reply: { id: makeId('rep'), ts: nowTs, title: customer.name, body: spoken, spokenText: spoken, tone: 'success' },
    };
  }

  // Mark reminder as sent by voice
  if (intent.kind === 'mark_reminder_sent') {
    const { customer, outcome } = resolveForAction();
    if (outcome || !customer) return outcome!;
    const aging = computeCustomerAging(customer.id, ctx.events, nowTs);
    if (aging.overduePaise <= 0) {
      return {
        intent, validationNotes: notes, nextPending: null, nextClarification: null,
        reply: {
          id: makeId('rep'), ts: nowTs, title: customer.name, body: tpl.no_reminders,
          spokenText: tpl.no_reminders, tone: 'neutral',
        },
      };
    }
    const spoken = fillTemplate(tpl.reminder_marked, { customer: customer.name });
    notes.push(`Marked reminder sent for ${customer.name}`);
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      markReminderSent: { customerId: customer.id, overduePaise: aging.overduePaise },
      reply: { id: makeId('rep'), ts: nowTs, title: customer.name, body: spoken, spokenText: spoken, tone: 'success' },
    };
  }

  // Prepare reminders for everyone
  if (intent.kind === 'prepare_all_reminders') {
    notes.push('Opened reminder queue.');
    return {
      intent, validationNotes: notes, nextPending: null, nextClarification: null,
      navigateTo: '/app/remind', prepareAllReminders: true,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Reminders' : 'याद दिहानी',
        body: tpl.all_reminders, spokenText: tpl.all_reminders, tone: 'neutral',
      },
    };
  }

  // Ordinal pick without an active clarification
  if (intent.kind === 'pick_option') {
    const spoken = ctx.pending ? tpl.confirm_or_discard_first : tpl.not_understood;
    return {
      intent, validationNotes: notes, nextPending: ctx.pending, nextClarification: ctx.clarification,
      reply: {
        id: makeId('rep'), ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Please choose a card' : 'कृपया कार्ड चुनें',
        body: spoken, spokenText: spoken, tone: 'warning',
      },
    };
  }

  // Undo latest entry
  if (intent.kind === 'undo') {
    const group = getLatestUndoableGroup(ctx.events);
    if (group.length === 0) {
      return {
        intent,
        validationNotes: ['No undoable events found.'],
        nextPending: null,
        nextClarification: null,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: ctx.uiLanguage === 'en' ? 'Nothing to undo' : 'Undo',
          body: tpl.nothing_to_undo,
          spokenText: tpl.nothing_to_undo,
          tone: 'neutral',
        },
      };
    }
    const primary = group[0];
    const cust = ctx.customers.find((c) => c.id === primary.customerId);
    const summary = `${cust?.name ?? 'Walk-in'} ${formatSpokenRupees(primary.amountPaise)}`;
    const pending: PendingAction = {
      id: makeId('pend'),
      kind: 'undo',
      transcript: intent.rawText,
      customerId: cust?.id,
      customerName: cust?.name,
      customerMatchStatus: cust ? 'exact' : 'walkin',
      amountPaise: primary.amountPaise,
      items: primary.items ?? [],
      targetEventIds: group.map((g) => g.id),
      uncertainFields: [],
      warnings: [],
      unclearAttempts: 0,
    };
    const spoken = fillTemplate(tpl.undo_confirm, { summary });
    notes.push(`Staged undo for event(s): ${group.map((g) => g.id).join(', ')}`);
    return {
      intent,
      validationNotes: notes,
      nextPending: pending,
      nextClarification: null,
      shouldAutoListenFollowUp: true,
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: ctx.uiLanguage === 'en' ? 'Confirm Undo' : tpl.undo_confirm.replace('{summary}', summary),
        body: spoken,
        spokenText: spoken,
        tone: 'warning',
      },
    };
  }

  // Add customer command ("Naya customer Anil jodo")
  if (intent.kind === 'add_customer') {
    if (!intent.customerQuery) {
      return promptForCustomer(intent, ctx, notes);
    }
    const pending: PendingAction = {
      id: makeId('pend'),
      kind: 'add_customer',
      transcript: intent.rawText,
      customerName: capitalizeName(intent.customerQuery),
      customerMatchStatus: 'new',
      amountPaise: 0,
      items: [],
      uncertainFields: [],
      warnings: [],
      unclearAttempts: 0,
    };
    const spoken = fillTemplate(tpl.ask_new_customer, { customer: pending.customerName ?? '' });
    return {
      intent,
      validationNotes: [`Staged new customer: ${pending.customerName}`],
      nextPending: pending,
      nextClarification: null,
      shouldAutoListenFollowUp: true,
      reply: {
        id: makeId('rep'),
        ts: nowTs,
        title: pending.customerName ?? 'New customer',
        body: spoken,
        spokenText: spoken,
        tone: 'neutral',
      },
    };
  }

  // Correction with nothing pending -> stage adjustment to last committed credit sale
  if (intent.kind === 'correction') {
    const lastGroup = getLatestUndoableGroup(ctx.events);
    const lastCredit = lastGroup.find((e) => e.type === 'sale' && e.payment === 'credit');
    if (lastCredit && intent.amountRupees !== undefined) {
      const cust = ctx.customers.find((c) => c.id === lastCredit.customerId);
      const newAmountPaise = rupeesToPaise(intent.amountRupees);
      const pending: PendingAction = {
        id: makeId('pend'),
        kind: 'adjustment',
        transcript: intent.rawText,
        customerId: cust?.id,
        customerName: cust?.name,
        customerMatchStatus: 'exact',
        amountPaise: newAmountPaise,
        items: intent.items.length > 0 ? intent.items : (lastCredit.items ?? []),
        targetEventIds: [lastCredit.id],
        uncertainFields: [],
        warnings: [],
        unclearAttempts: 0,
      };
      const spoken = fillTemplate(tpl.confirm_adjustment, {
        customer: cust?.name ?? '',
        amount: formatSpokenRupees(newAmountPaise),
      });
      notes.push(`Staged adjustment on ${lastCredit.id} -> ${newAmountPaise} paise`);
      return {
        intent,
        validationNotes: notes,
        nextPending: pending,
        nextClarification: null,
        shouldAutoListenFollowUp: true,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: ctx.uiLanguage === 'en' ? 'Confirm Adjustment' : 'सुधार की पुष्टि',
          body: spoken,
          spokenText: spoken,
          tone: 'warning',
        },
      };
    }
  }

  // Transactions: credit_sale, cash_sale, part_payment_sale, payment
  if (
    intent.kind === 'credit_sale' ||
    intent.kind === 'cash_sale' ||
    intent.kind === 'part_payment_sale' ||
    intent.kind === 'payment'
  ) {
    // 1. Walk-in cash sale needs no customer if customerQuery is absent
    if (intent.kind === 'cash_sale' && !intent.customerQuery) {
      if (intent.amountRupees === undefined || intent.amountRupees <= 0) {
        return promptForAmount(intent, ctx, notes);
      }
      return buildFromResolvedIntent(
        { ...intent, kind: 'cash_sale' },
        undefined,
        'walkin',
        ctx,
        notes,
      );
    }

    // 2. Credit/Payment/Named-Cash requires customer resolution
    if (!intent.customerQuery) {
      return promptForCustomer(intent, ctx, notes);
    }

    const res = resolveCustomerByName(intent.customerQuery, ctx.customers);
    if (res.kind === 'ambiguous' && res.candidates) {
      return promptDisambiguation(intent, res.candidates, ctx, notes);
    }

    if (res.kind === 'none') {
      const proposed = capitalizeName(intent.customerQuery);
      const spoken = fillTemplate(tpl.ask_new_customer, { customer: proposed });
      notes.push(`Unknown customer "${proposed}" — offering to create.`);
      return {
        intent,
        validationNotes: notes,
        nextPending: null,
        nextClarification: {
          kind: 'confirm_new_customer',
          promptText:
            ctx.uiLanguage === 'en'
              ? `New customer "${proposed}"? Add to your ledger and continue?`
              : spoken,
          spokenText: spoken,
          proposedCustomerName: proposed,
          draftIntent: intent,
        },
        shouldAutoListenFollowUp: true,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: proposed,
          body: spoken,
          spokenText: spoken,
          tone: 'neutral',
        },
      };
    }

    return buildFromResolvedIntent(
      intent as ParsedIntent & {
        kind: 'credit_sale' | 'cash_sale' | 'part_payment_sale' | 'payment';
      },
      res.customer!,
      res.kind === 'exact' ? 'exact' : 'similar',
      ctx,
      notes,
    );
  }

  // Unrecognized utterance -> Never guess! Show 2 helpful examples.
  const examples = TRY_SAYING_HOME[ctx.uiLanguage].slice(0, 2).map((e) => e.utterance);
  notes.push('Intent unknown — returning fallback guidance with examples.');
  return {
    intent,
    validationNotes: notes,
    nextPending: null,
    nextClarification: null,
    reply: {
      id: makeId('rep'),
      ts: nowTs,
      title:
        ctx.uiLanguage === 'kn'
          ? 'ಅರ್ಥವಾಗಲಿಲ್ಲ'
          : ctx.uiLanguage === 'hi'
            ? 'समझ नहीं आया'
            : 'I did not understand that',
      body: tpl.not_understood,
      spokenText: tpl.not_understood,
      tone: 'warning',
      suggestions: examples,
    },
  };
}

function buildFromResolvedIntent(
  intent: ParsedIntent & {
    kind: 'credit_sale' | 'cash_sale' | 'part_payment_sale' | 'payment';
  },
  customer: Customer | undefined,
  matchStatus: PendingAction['customerMatchStatus'],
  ctx: DialogueContextInput,
  notes: string[],
): DialogueStepOutcome {
  const nowTs = ctx.nowTs ?? Date.now();
  const tpl = SPOKEN_TEMPLATES[ctx.voiceLocale];

  const aging = customer ? computeCustomerAging(customer.id, ctx.events, nowTs) : null;

  // Resolve "poora chuka diya" full balance payment
  let amountPaise =
    intent.amountRupees !== undefined ? rupeesToPaise(intent.amountRupees) : 0;
  if (intent.kind === 'payment' && intent.isFullPayment && aging) {
    if (aging.balancePaise <= 0) {
      const msg =
        ctx.uiLanguage === 'en'
          ? `${customer?.name} already has ₹0 balance due.`
          : fillTemplate(tpl.balance, { customer: customer?.name ?? '', balance: '0' });
      return {
        intent,
        validationNotes: ['Full payment requested, but customer owes ₹0.'],
        nextPending: null,
        nextClarification: null,
        reply: {
          id: makeId('rep'),
          ts: nowTs,
          title: customer?.name ?? '',
          body: msg,
          spokenText: msg,
          tone: 'neutral',
        },
      };
    }
    amountPaise = aging.balancePaise;
    notes.push(`Resolved full balance payment = ${amountPaise} paise.`);
  }

  if (amountPaise <= 0) {
    return promptForAmount(
      customer ? { ...intent, customerQuery: customer.name } : intent,
      ctx,
      notes,
    );
  }

  const warnings: ValidationWarning[] = [];
  let requiresSlowRead = false;

  // 1. Overdue heads-up on credit sale
  if (
    (intent.kind === 'credit_sale' || intent.kind === 'part_payment_sale') &&
    customer &&
    aging &&
    aging.overduePaise > 0
  ) {
    const spokenWarn = fillTemplate(tpl.overdue_heads_up, {
      customer: customer.name,
      overdue: formatSpokenRupees(aging.overduePaise),
      days: aging.oldestOverdueDays,
    });
    const uiWarn =
      ctx.uiLanguage === 'en'
        ? `Note: ${customer.name} has had ${formatINR(aging.overduePaise)} overdue for ${aging.oldestOverdueDays} days.`
        : spokenWarn;
    warnings.push({
      kind: 'overdue_heads_up',
      message: uiWarn,
      spokenMessage: spokenWarn,
    });
    notes.push(`Overdue heads-up triggered: ${aging.overduePaise} paise (${aging.oldestOverdueDays}d).`);
  }

  // 2. Unusual amount (> ₹10,000 OR > 10x customer average with >= 3 prior credit sales)
  const isOver10k = amountPaise > 1000000;
  const isOver10xAvg =
    Boolean(aging && aging.creditSaleCount >= 3 && amountPaise > 10 * aging.avgCreditSalePaise);
  if (isOver10k || isOver10xAvg) {
    requiresSlowRead = true;
    const spokenWarn = fillTemplate(tpl.unusual_amount, {
      amount: formatSpokenRupees(amountPaise),
    });
    const uiWarn =
      ctx.uiLanguage === 'en'
        ? `Unusual amount (${formatINR(amountPaise)}). Please double-check and explicitly confirm "Yes".`
        : spokenWarn;
    warnings.push({
      kind: 'unusual_amount',
      message: uiWarn,
      spokenMessage: spokenWarn,
    });
    notes.push('Unusual amount warning triggered.');
  }

  // 3. Duplicate warning within 10 minutes
  if (customer) {
    const expectedType = intent.kind === 'payment' ? 'payment' : 'sale';
    const duplicate = ctx.events.find(
      (ev) =>
        ev.customerId === customer.id &&
        ev.type === expectedType &&
        ev.amountPaise === amountPaise &&
        nowTs - ev.ts <= TEN_MINUTES_MS,
    );
    if (duplicate) {
      const spokenWarn = fillTemplate(tpl.duplicate_warning, {
        customer: customer.name,
        amount: formatSpokenRupees(amountPaise),
      });
      const uiWarn =
        ctx.uiLanguage === 'en'
          ? `Just recorded ${formatINR(amountPaise)} for ${customer.name} within the last 10 minutes. Save again?`
          : spokenWarn;
      warnings.push({
        kind: 'duplicate_warning',
        message: uiWarn,
        spokenMessage: spokenWarn,
      });
      notes.push('Duplicate within 10 minutes detected.');
    }
  }

  // 4. Overpayment check
  if (intent.kind === 'payment' && customer && aging && amountPaise > Math.max(0, aging.balancePaise)) {
    const spokenWarn = fillTemplate(tpl.overpayment, {
      amount: formatSpokenRupees(amountPaise),
    });
    const uiWarn =
      ctx.uiLanguage === 'en'
        ? `${formatINR(amountPaise)} is more than ${customer.name}'s current due (${formatINR(Math.max(0, aging.balancePaise))}). Treat excess as advance?`
        : spokenWarn;
    warnings.push({
      kind: 'overpayment',
      message: uiWarn,
      spokenMessage: spokenWarn,
    });
    notes.push('Overpayment warning triggered.');
  }

  const uncertain: PendingAction['uncertainFields'] = [...intent.uncertainFields];
  if (matchStatus === 'similar' && !uncertain.includes('customer')) {
    uncertain.push('customer');
  }

  const pending: PendingAction = {
    id: makeId('pend'),
    kind: intent.kind,
    transcript: intent.rawText,
    customerId: customer?.id,
    customerName: customer?.name,
    customerMatchStatus: matchStatus,
    amountPaise,
    paidNowPaise:
      intent.paidNowRupees !== undefined ? rupeesToPaise(intent.paidNowRupees) : undefined,
    items: intent.items,
    uncertainFields: uncertain,
    warnings,
    requiresSlowRead,
    requiresSecondConfirm: warnings.some(
      (w) => w.kind === 'overpayment' || w.kind === 'duplicate_warning',
    ),
    unclearAttempts: 0,
  };

  const spoken = buildPendingSpokenConfirmation(pending, ctx.voiceLocale, intent.isFullPayment);
  notes.push(`Staged ${pending.kind} for ${customer?.name ?? 'Walk-in'}: ${amountPaise} paise`);

  return {
    intent,
    validationNotes: notes,
    nextPending: pending,
    nextClarification: null,
    shouldAutoListenFollowUp: true,
    reply: {
      id: makeId('rep'),
      ts: nowTs,
      title:
        ctx.uiLanguage === 'kn'
          ? 'ದಯವಿಟ್ಟು ದೃಢೀಕರಿಸಿ'
          : ctx.uiLanguage === 'hi'
            ? 'पुष्टि करें'
            : 'Confirm Entry',
      body: spoken,
      spokenText: spoken,
      tone: warnings.length > 0 ? 'warning' : 'neutral',
    },
  };
}

function applyCorrectionToPending(
  intent: ParsedIntent,
  current: PendingAction,
  ctx: DialogueContextInput,
  notes: string[],
): DialogueStepOutcome {
  let updated: PendingAction = {
    ...current,
    items: current.items.map((it) => ({ ...it })),
    unclearAttempts: 0,
  };

  // Customer change ("Ramesh nahi, Rakesh")
  const newCustQuery = intent.secondCustomerQuery || intent.customerQuery;
  if (newCustQuery) {
    const res = resolveCustomerByName(newCustQuery, ctx.customers);
    if (res.customer) {
      updated.customerId = res.customer.id;
      updated.customerName = res.customer.name;
      updated.customerMatchStatus = res.kind === 'exact' ? 'exact' : 'similar';
      notes.push(`Correction updated customer -> ${res.customer.name}`);
    } else if (intent.customerQuery && intent.secondCustomerQuery) {
      // Item-name rename ("chawal nahi, atta") — neither spelling is a customer.
      const idx = updated.items.findIndex((it) =>
        it.name.toLowerCase().includes(intent.customerQuery!.toLowerCase()),
      );
      if (idx >= 0) {
        updated.items[idx] = {
          ...updated.items[idx],
          name: intent.secondCustomerQuery,
        };
        notes.push(`Correction renamed item -> ${intent.secondCustomerQuery}`);
      }
    }
  }

  // Type correction ("udhaar nahi, cash" / "cash nahi, udhaar")
  if ((updated.kind === 'credit_sale' || updated.kind === 'cash_sale') && /(nahi|नहीं|ಇಲ್ಲ)/i.test(intent.rawText)) {
    if (/(cash|nakad|नकद|ನಗದು)/i.test(intent.rawText)) {
      updated.kind = 'cash_sale';
      notes.push('Correction changed sale type -> cash');
    } else if (/(udhaar|udhar|उधार|ಉದ್ರಿ)/i.test(intent.rawText)) {
      updated.kind = 'credit_sale';
      notes.push('Correction changed sale type -> credit');
    }
  }

  // Amount change
  if (intent.amountRupees !== undefined && intent.amountRupees > 0) {
    updated.amountPaise = rupeesToPaise(intent.amountRupees);
    notes.push(`Correction updated amount -> ₹${intent.amountRupees}`);
  }

  // Item quantity / unit / name update ("nahi nahi, chawal teen kilo kar do")
  if (intent.items.length > 0) {
    for (const corrItem of intent.items) {
      const existingIdx = updated.items.findIndex(
        (it) =>
          it.name.toLowerCase().includes(corrItem.name.toLowerCase()) ||
          corrItem.name.toLowerCase().includes(it.name.toLowerCase()),
      );
      if (existingIdx >= 0) {
        updated.items[existingIdx] = {
          ...updated.items[existingIdx],
          qty: corrItem.qty ?? updated.items[existingIdx].qty,
          unit: corrItem.unit ?? updated.items[existingIdx].unit,
        };
        notes.push(`Correction updated item "${updated.items[existingIdx].name}" -> qty ${corrItem.qty}`);
      } else {
        updated.items.push(corrItem);
        notes.push(`Correction added item "${corrItem.name}"`);
      }
    }
  }

  const spoken = buildPendingSpokenConfirmation(updated, ctx.voiceLocale);
  return {
    intent,
    validationNotes: notes,
    nextPending: updated,
    nextClarification: null,
    shouldAutoListenFollowUp: true,
    reply: {
      id: makeId('rep'),
      ts: ctx.nowTs ?? Date.now(),
      title: ctx.uiLanguage === 'en' ? 'Updated — Confirm?' : 'बदलाव किया गया',
      body: spoken,
      spokenText: spoken,
      tone: 'neutral',
    },
  };
}

export function buildPendingSpokenConfirmation(
  pending: PendingAction,
  locale: VoiceLocale,
  isFullPayment = false,
): string {
  const tpl = SPOKEN_TEMPLATES[locale];
  const itemsStr = formatItemsList(pending.items);
  const amountStr = formatSpokenRupees(pending.amountPaise);
  const prefixWarnings = pending.warnings.map((w) => w.spokenMessage).join(' ');

  let core = '';
  if (pending.kind === 'credit_sale') {
    core = itemsStr
      ? fillTemplate(tpl.confirm_sale, {
          customer: pending.customerName ?? '',
          items: itemsStr,
          amount: amountStr,
        })
      : fillTemplate(tpl.confirm_sale_no_items, {
          customer: pending.customerName ?? '',
          amount: amountStr,
        });
  } else if (pending.kind === 'cash_sale') {
    core = pending.customerName
      ? fillTemplate(tpl.confirm_cash, {
          customer: pending.customerName,
          items: itemsStr || (locale === 'kn' ? 'ಸಾಮಾನು' : 'सामान'),
          amount: amountStr,
        })
      : fillTemplate(tpl.confirm_cash_walkin, {
          items: itemsStr ? `${itemsStr},` : '',
          amount: amountStr,
        });
  } else if (pending.kind === 'part_payment_sale') {
    const paidPaise = pending.paidNowPaise ?? 0;
    const duePaise = Math.max(0, pending.amountPaise - paidPaise);
    core = fillTemplate(tpl.confirm_part_payment, {
      customer: pending.customerName ?? '',
      amount: amountStr,
      paid: formatSpokenRupees(paidPaise),
      due: formatSpokenRupees(duePaise),
    });
  } else if (pending.kind === 'payment') {
    core = fillTemplate(isFullPayment ? tpl.confirm_full_payment : tpl.confirm_payment, {
      customer: pending.customerName ?? '',
      amount: amountStr,
    });
  } else if (pending.kind === 'adjustment') {
    core = fillTemplate(tpl.confirm_adjustment, {
      customer: pending.customerName ?? '',
      amount: amountStr,
    });
  } else if (pending.kind === 'undo') {
    core = fillTemplate(tpl.undo_confirm, {
      summary: `${pending.customerName ?? ''} ${amountStr}`,
    });
  } else if (pending.kind === 'add_customer') {
    core = fillTemplate(tpl.ask_new_customer, {
      customer: pending.customerName ?? '',
    });
  }

  return prefixWarnings ? `${prefixWarnings} ${core}` : core;
}

export function buildPlainUnderstoodSummary(
  pending: PendingAction,
  uiLanguage: UILanguage,
  events?: LedgerEvent[],
): string {
  const itemsStr = formatItemsList(pending.items);
  const amt = formatINR(pending.amountPaise);

  if (uiLanguage === 'hi') {
    if (pending.kind === 'credit_sale') {
      return `${pending.customerName} को उधार बिक्री${itemsStr ? `: ${itemsStr}` : ''}, ${amt}`;
    }
    if (pending.kind === 'cash_sale') {
      return `${pending.customerName ? `${pending.customerName} को ` : ''}नकद बिक्री${itemsStr ? `: ${itemsStr}` : ''}, ${amt}`;
    }
    if (pending.kind === 'part_payment_sale') {
      const paid = pending.paidNowPaise ?? 0;
      return `${pending.customerName}: कुल ${amt}, अभी दिए ${formatINR(paid)}, उधार ${formatINR(pending.amountPaise - paid)}`;
    }
    if (pending.kind === 'payment') {
      return `${pending.customerName} से भुगतान मिला: ${amt}`;
    }
    if (pending.kind === 'undo') {
      return `पिछली प्रविष्टि रद्द करें (${pending.customerName ?? 'फुटकर'} — ${amt})`;
    }
    if (pending.kind === 'adjustment') {
      return `${pending.customerName} की पिछली प्रविष्टि सुधार कर ${amt} करें`;
    }
    return `नया ग्राहक जोड़ें: ${pending.customerName}`;
  }

  if (uiLanguage === 'kn') {
    if (pending.kind === 'credit_sale') {
      return `${pending.customerName} ಅವರಿಗೆ ಉದ್ರಿ ಮಾರಾಟ${itemsStr ? `: ${itemsStr}` : ''}, ${amt}`;
    }
    if (pending.kind === 'cash_sale') {
      return `${pending.customerName ? `${pending.customerName} ಅವರಿಗೆ ` : ''}ನಗದು ಮಾರಾಟ${itemsStr ? `: ${itemsStr}` : ''}, ${amt}`;
    }
    if (pending.kind === 'part_payment_sale') {
      const paid = pending.paidNowPaise ?? 0;
      return `${pending.customerName}: ಒಟ್ಟು ${amt}, ಈಗ ಕೊಟ್ಟಿದ್ದು ${formatINR(paid)}, ಉದ್ರಿ ${formatINR(pending.amountPaise - paid)}`;
    }
    if (pending.kind === 'payment') {
      return `${pending.customerName} ಅವರಿಂದ ಪಾವತಿ: ${amt}`;
    }
    if (pending.kind === 'undo') {
      return `ಹಿಂದಿನ ದಾಖಲೆ ರದ್ದು (${pending.customerName ?? ''} — ${amt})`;
    }
    if (pending.kind === 'adjustment') {
      return `${pending.customerName} ಅವರ ದಾಖಲೆ ${amt} ಕ್ಕೆ ತಿದ್ದುಪಡಿ`;
    }
    return `ಹೊಸ ಗ್ರಾಹಕ ಸೇರಿಸಿ: ${pending.customerName}`;
  }

  // English default
  if (pending.kind === 'credit_sale') {
    return `Credit sale to ${pending.customerName}${itemsStr ? `: ${itemsStr}` : ''}, ${amt}`;
  }
  if (pending.kind === 'cash_sale') {
    return `Cash sale${pending.customerName ? ` to ${pending.customerName}` : ' (Walk-in)'}${itemsStr ? `: ${itemsStr}` : ''}, ${amt}`;
  }
  if (pending.kind === 'part_payment_sale') {
    const paid = pending.paidNowPaise ?? 0;
    return `Sale to ${pending.customerName}: ${amt} total, ${formatINR(paid)} paid now, ${formatINR(pending.amountPaise - paid)} credit`;
  }
  if (pending.kind === 'payment') {
    return `Payment received from ${pending.customerName}: ${amt}`;
  }
  if (pending.kind === 'undo') {
    const targetInfo =
      events && pending.targetEventIds?.[0]
        ? (() => {
            const ev = events.find((e) => e.id === pending.targetEventIds![0]);
            return ev ? formatINR(Math.abs(getEffectiveEventDelta(ev, events) || ev.amountPaise)) : amt;
          })()
        : amt;
    return `Reverse latest entry for ${pending.customerName ?? 'Walk-in'} (${targetInfo})`;
  }
  if (pending.kind === 'adjustment') {
    return `Adjust latest credit sale for ${pending.customerName} to ${amt}`;
  }
  return `Add new customer: ${pending.customerName}`;
}

function promptDisambiguation(
  intent: ParsedIntent,
  candidates: Customer[],
  ctx: DialogueContextInput,
  notes: string[],
): DialogueStepOutcome {
  const tpl = SPOKEN_TEMPLATES[ctx.voiceLocale];
  const [a, b] = candidates;
  const spoken = fillTemplate(tpl.ask_pick, { a: a.name, b: b.name });
  const promptText = ctx.uiLanguage === 'en' ? `Did you mean ${a.name} or ${b.name}?` : spoken;
  notes.push(`Ambiguous customer "${intent.customerQuery}" -> ${a.name} vs ${b.name}`);
  return {
    intent,
    validationNotes: notes,
    nextPending: null,
    nextClarification: {
      kind: 'disambiguate_customer',
      promptText,
      spokenText: spoken,
      candidates: [a, b],
      draftIntent: intent,
    },
    shouldAutoListenFollowUp: true,
    reply: {
      id: makeId('rep'),
      ts: ctx.nowTs ?? Date.now(),
      title: promptText,
      body: promptText,
      spokenText: spoken,
      tone: 'warning',
    },
  };
}

function promptForAmount(
  intent: ParsedIntent,
  ctx: DialogueContextInput,
  notes: string[],
): DialogueStepOutcome {
  const tpl = SPOKEN_TEMPLATES[ctx.voiceLocale];
  const spoken = tpl.ask_amount;
  const promptText = ctx.uiLanguage === 'en' ? 'How many rupees?' : spoken;
  notes.push('Missing amount — asking user.');
  return {
    intent,
    validationNotes: notes,
    nextPending: null,
    nextClarification: {
      kind: 'ask_amount',
      promptText,
      spokenText: spoken,
      draftIntent: intent,
    },
    shouldAutoListenFollowUp: true,
    reply: {
      id: makeId('rep'),
      ts: ctx.nowTs ?? Date.now(),
      title: promptText,
      body: promptText,
      spokenText: spoken,
      tone: 'neutral',
    },
  };
}

function promptForCustomer(
  intent: ParsedIntent,
  ctx: DialogueContextInput,
  notes: string[],
): DialogueStepOutcome {
  const tpl = SPOKEN_TEMPLATES[ctx.voiceLocale];
  const spoken = tpl.ask_customer;
  const promptText = ctx.uiLanguage === 'en' ? 'For which customer?' : spoken;
  notes.push('Missing customer — asking user.');
  return {
    intent,
    validationNotes: notes,
    nextPending: null,
    nextClarification: {
      kind: 'ask_customer',
      promptText,
      spokenText: spoken,
      draftIntent: intent,
    },
    shouldAutoListenFollowUp: true,
    reply: {
      id: makeId('rep'),
      ts: ctx.nowTs ?? Date.now(),
      title: promptText,
      body: promptText,
      spokenText: spoken,
      tone: 'neutral',
    },
  };
}

function capitalizeName(raw: string): string {
  const clean = raw.trim();
  if (!clean) return clean;
  return clean
    .split(/\s+/)
    .map((w) => (w[0] ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}
