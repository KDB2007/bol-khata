import type { EventItem, ParsedIntent, UILanguage } from '@/types/ledger';
import { replaceSpokenNumbersWithDigits } from './spokenNumbers';

const YES_WORDS = new Set([
  'haan', 'ha', 'han', 'haanji', 'haji', 'हाँ', 'हां', 'हा',
  'sahi', 'सही', 'theek', 'thik', 'ठीक', 'yes', 'yep', 'ok', 'okay',
  'houdu', 'haudu', 'ಹೌದು', 'sari', 'ಸರಿ', 'ಹೂಂ', 'hu', 'pक्का', 'pakka',
]);

const NO_WORDS = new Set([
  'nahi', 'nahin', 'na', 'नहीं', 'ना', 'मत',
  'illa', 'ಇಲ್ಲ', 'beda', 'ಬೇಡ', 'galat', 'गलत', 'no', 'nope',
]);

const UNIT_ALIASES: Record<string, string> = {
  kilo: 'kg', kg: 'kg', किग्रा: 'kg', किलो: 'kg', ಕಿಲೋ: 'kg', ಕೆಜಿ: 'kg',
  gram: 'g', gm: 'g', ग्राम: 'g', ಗ್ರಾಂ: 'g',
  packet: 'packet', pkt: 'packet', पैकेट: 'packet', ಪ್ಯಾಕೆಟ್: 'packet',
  litre: 'litre', liter: 'litre', ltr: 'litre', लीटर: 'litre', ಲೀಟರ್: 'litre',
  dozen: 'dozen', दर्जन: 'dozen', ಡಜನ್: 'dozen',
  piece: 'pc', pcs: 'pc', नग: 'pc',
};

const CURRENCY_STOPWORDS = new Set([
  'rupaye', 'rupaya', 'rupay', 'rupai', 'rupayi', 'rupee', 'rupees', 'rs', 'inr',
  'का', 'के', 'की', 'रुपये', 'रुपया', 'ರೂಪಾಯಿ', 'ರೂ', 'ರ',
]);

// Words that are grammar, not an item name — includes Hindi and transliterated
// Kannada cues produced by Whisper.
const NON_ITEM_WORDS = new Set([
  'ko', 'ne', 'ka', 'ke', 'se', 'ge', 'को', 'ने', 'का', 'के', 'से', 'ಗೆ',
  'udhaar', 'udhar', 'udri', 'udhaara', 'cash', 'nakad', 'nagad',
  'baaki', 'baki', 'बाकी', 'ಬಾಕಿ', 'diye', 'diya', 'दिए', 'ಉದ್ರಿ',
]);

const CREDIT_TRIGGERS = ['udhaar', 'udhar', 'udri', 'udhaara', 'उधार', 'ಉದ್ರಿ', 'ಸಾಲ', 'credit', 'khate mein', 'खाते में'];
const CASH_TRIGGERS = ['cash', 'nakad', 'nagad', 'नकद', 'ಕ್ಯಾಶ್', 'ನಗದು'];
const PAYMENT_TRIGGERS = [
  'diye', 'diya', 'de diye', 'de diya', 'jama', 'paid', 'chuka', 'chukaya',
  'दिए', 'दिया', 'जमा', 'चुका', ' चुकाया', 'ಕೊಟ್ಟರು', 'ಕೊಟ್ಟ', 'ಕೊಟ್ಟಿದ್ದಾರೆ', 'ಪಾವತಿ',
];
const FULL_PAYMENT_TRIGGERS = [
  'poora', 'pura', 'पूरा', 'सारा', 'ಪೂರ್ತಿ', 'ಸಂಪೂರ್ಣ', 'full',
];

function containsAny(text: string, triggers: string[]): boolean {
  return triggers.some((w) => {
    if (/^[a-z\s]+$/.test(w)) {
      const re = new RegExp(`(^|\\s|[.,!?])${w.trim()}($|\\s|[.,!?])`, 'i');
      return re.test(text);
    }
    return text.includes(w.trim());
  });
}

function cleanCustomerSpan(raw: string): string {
  return raw
    .replace(/^(naya customer|new customer|नया ग्राहक|ಹೊಸ ಗ್ರಾಹಕ|customer|ग्राहक|ಗ್ರಾಹಕ)\s+/i, '')
    .replace(/\s+(ji|जी|ಅವರು|avaru)$/i, '')
    .replace(/[.,!?।:;]/g, '')
    .trim();
}

export function parseUtterance(rawTranscript: string): ParsedIntent {
  const trimmed = rawTranscript.trim();
  if (!trimmed) {
    return { kind: 'unknown', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  const textWithDigits = replaceSpokenNumbersWithDigits(trimmed);
  const lower = textWithDigits.toLowerCase();
  const cleanSingleToken = lower.replace(/[.,!?।:;]/g, '').trim();
  const words = cleanSingleToken.split(/\s+/).filter(Boolean);

  // 1. Pure stop / repeat / help / language switch
  if (words.length <= 2 && (words.includes('stop') || words.includes('ruko') || words.includes('रुको') || words.includes('ನಿಲ್ಲಿಸಿ'))) {
    return { kind: 'stop', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  if (
    lower.includes('phir se bolo') ||
    lower.includes('repeat') ||
    lower.includes('फिर से बोलो') ||
    lower.includes('ಮತ್ತೆ ಹೇಳಿ')
  ) {
    return { kind: 'repeat', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  if (
    cleanSingleToken === 'help' ||
    lower.includes('kya bol sakta') ||
    lower.includes('what can i say') ||
    lower.includes('मदद') ||
    lower.includes('ಸಹಾಯ')
  ) {
    return { kind: 'help', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  if (
    (lower.includes('kannada') || lower.includes('कन्नड़') || lower.includes('ಕನ್ನಡ')) &&
    (lower.includes('badlo') || lower.includes('switch') || lower.includes('karo') || lower.includes('kar do') || lower.includes('bolo') || lower.includes('ಮಾಡಿ') || lower.includes('ಹೇಳಿ') || lower.includes('बदलो') || lower.includes('बोलो'))
  ) {
    return { kind: 'switch_language', rawText: rawTranscript, targetLanguage: 'kn', items: [], uncertainFields: [] };
  }
  if (
    (lower.includes('hindi') || lower.includes('हिंदी') || lower.includes('ಹಿಂದಿ')) &&
    (lower.includes('badlo') || lower.includes('switch') || lower.includes('karo') || lower.includes('kar do') || lower.includes('bolo') || lower.includes('ಮಾಡಿ') || lower.includes('ಹೇಳಿ') || lower.includes('बदलो') || lower.includes('बोलो'))
  ) {
    return { kind: 'switch_language', rawText: rawTranscript, targetLanguage: 'hi', items: [], uncertainFields: [] };
  }
  if (
    (lower.includes('english') || lower.includes('अंग्रेजी') || lower.includes('ಇಂಗ್ಲಿಷ್')) &&
    (lower.includes('badlo') || lower.includes('switch') || lower.includes('karo') || lower.includes('kar do'))
  ) {
    return { kind: 'switch_language', rawText: rawTranscript, targetLanguage: 'en', items: [], uncertainFields: [] };
  }

  // 2. Correction ("nahi nahi, chawal teen kilo kar do", "Ramesh nahi, Rakesh")
  // Must check BEFORE pure "no" because corrections often begin with "nahi nahi"
  const startsWithDoubleNo = /^(nahi\s+nahi|नहीं\s+नहीं|ಇಲ್ಲ\s+ಇಲ್ಲ|no\s+no)/i.test(cleanSingleToken);
  const hasCorrectionVerb =
    lower.includes('kar do') ||
    lower.includes('kardo') ||
    lower.includes('कर दो') ||
    lower.includes('ಮಾಡಿ') ||
    /\b(\S+)\s+(nahi|नहीं|ಇಲ್ಲ)\s*,?\s*(\S+)$/i.test(cleanSingleToken);

  if (startsWithDoubleNo || (hasCorrectionVerb && words.length >= 3 && !containsAny(lower, CREDIT_TRIGGERS))) {
    return parseCorrection(rawTranscript, textWithDigits);
  }

  // 3. Pure Yes / No confirmation (short replies)
  if (words.length <= 3 && words.every((w) => YES_WORDS.has(w) || w === 'ji' || w === 'जी')) {
    return { kind: 'confirm_yes', rawText: rawTranscript, items: [], uncertainFields: [] };
  }
  if (words.length <= 2 && words.every((w) => NO_WORDS.has(w))) {
    return { kind: 'confirm_no', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  // 4. Undo / Cancel last entry ("pichla entry cancel kar", "Arjun ka pichla entry cancel")
  if (
    containsAny(lower, ['undo', 'cancel', 'pichla', 'pichhla', 'रद्द', 'कैंसिल', 'पिछला', 'पिछली', 'ರದ್ದು', 'ಹಿಂದಿನ']) &&
    !/(pichla|last|पिछला|ಹಿಂದಿನ)\s+(payment|भुगतान|ಪಾವತಿ)/i.test(lower)
  ) {
    const cust = extractCustomerBeforePostposition(textWithDigits);
    return {
      kind: 'undo',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      items: [],
      uncertainFields: [],
    };
  }

  // 4b. Write-off ("Kiran ka 85 maaf kar do")
  if (
    containsAny(lower, ['maaf', 'माफ़', 'माफ', 'ಮನ್ನा', 'write off', 'writeoff']) &&
    !containsAny(lower, CREDIT_TRIGGERS)
  ) {
    const cust =
      extractCustomerBeforePostposition(textWithDigits) ||
      extractLeadingNameBeforeNumberOrVerb(textWithDigits);
    const { amountRupees } = extractAmountAndItems(textWithDigits, cust);
    const uncertain: ParsedIntent['uncertainFields'] = [];
    if (!cust) uncertain.push('customer');
    if (amountRupees === undefined) uncertain.push('amount');
    return {
      kind: 'writeoff',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      amountRupees,
      items: [],
      uncertainFields: uncertain,
    };
  }

  // 4c. Set a customer's phone number ("Arjun ka number 98450 12345")
  if (/(number|नंबर|ನಂಬರ)/i.test(lower) && /\d{6,}/.test(textWithDigits.replace(/\s/g, ''))) {
    const digits = textWithDigits.replace(/\D/g, '').slice(-10);
    const cust =
      extractCustomerBeforePostposition(textWithDigits) ||
      cleanCustomerSpan(textWithDigits.replace(/(ka|ki|ke)?\s*(number|नंबर|ನಂಬರ)[.!?।]?/gi, '').trim()) ||
      undefined;
    if (digits.length === 10) {
      return {
        kind: 'set_phone',
        rawText: rawTranscript,
        customerQuery: cust,
        phoneDigits: digits,
        items: [],
        uncertainFields: cust ? [] : ['customer'],
      };
    }
  }

  // 4d. Per-customer reminder language ("Sunita ko Kannada mein bhejo")
  if (
    /(kannada|कन्नड़|ಕನ್ನಡ|hindi|हिंदी|ಹಿಂದಿ)/i.test(lower) &&
    /(bhejo|भेजो|ಕಳುಹಿಸಿ)/i.test(lower)
  ) {
    const target: 'hi' | 'kn' = /(kannada|कन्नड़|ಕನ್ನಡ)/i.test(lower) ? 'kn' : 'hi';
    const cust = extractCustomerBeforePostposition(textWithDigits);
    return {
      kind: 'set_customer_language',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      targetCustomerLanguage: target,
      items: [],
      uncertainFields: cust ? [] : ['customer'],
    };
  }

  // 5. Add new customer ("Naya customer Anil jodo")
  if (
    (lower.includes('naya customer') ||
      lower.includes('new customer') ||
      lower.includes('नया ग्राहक') ||
      lower.includes('ಹೊಸ ಗ್ರಾಹಕ') ||
      lower.includes('jodo') ||
      lower.includes('जोड़ो') ||
      lower.includes('ಸೇರಿಸಿ')) &&
    !containsAny(lower, CREDIT_TRIGGERS) &&
    !containsAny(lower, PAYMENT_TRIGGERS)
  ) {
    const nameMatch = textWithDigits
      .replace(/naya customer|new customer|नया ग्राहक|ಹೊಸ ಗ್ರಾಹಕ|ko jodo|jodo|add|जोड़ो|को जोड़ो|ಸೇರಿಸಿ/gi, '')
      .trim();
    return {
      kind: 'add_customer',
      rawText: rawTranscript,
      customerQuery: cleanCustomerSpan(nameMatch) || undefined,
      items: [],
      uncertainFields: nameMatch ? [] : ['customer'],
    };
  }

  // 6. Questions & Navigation

  // 6-pre. Daily brief / spoken summary
  if (
    /(daily brief|aaj ka brief|आज का ब्रीफ್|ಇಂದಿನ ಸಾರಾಂಶ|summary sunao|सारांश सुनाओ|brief sunao)/i.test(lower)
  ) {
    return { kind: 'daily_brief', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  // 6-pre-b. Last payment question ("Ramesh ka pichla payment kab hua?")
  if (
    /(pichla payment|last payment|पिछला भुगतान|ಹಿಂದಿನ ಪಾವತಿ|payment kab|कब पैसे दिए)/i.test(lower)
  ) {
    const cust =
      extractCustomerBeforePostposition(textWithDigits) ||
      cleanCustomerSpan(textWithDigits.replace(/(pichla|last|पिछला|ಹಿಂದಿನ)?\s*(payment|भुगतान|ಪಾವತि).*$/i, '').trim()) ||
      undefined;
    return {
      kind: 'ask_last_payment',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      items: [],
      uncertainFields: cust ? [] : ['customer'],
    };
  }

  // 6-pre-c. Spoken last-N history ("pichle 5 entry sunao")
  if (
    /(pichle?|last)\s+\d+\s*(entry|entries|एंट्री|ಪ್ರವೇಶ)|last\s+\d+\s+entries/i.test(lower)
  ) {
    const limitMatch = textWithDigits.match(/\b(\d+)\b/);
    const cust = extractCustomerBeforePostposition(textWithDigits);
    return {
      kind: 'ask_customer_history',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      limit: limitMatch ? Math.min(Number(limitMatch[1]), 20) : undefined,
      items: [],
      uncertainFields: [],
    };
  }

  // 6-pre-d. Period summaries ("is hafte kitna?", "is mahine kitna?", "kal ka total")
  if (
    /(is hafte|is week|इस सप्ताह|ಈ ವಾರ|is mahine|this month|इस महीने|ಈ ತಿಂಗಳ|kal ka|कल का|ನಿನ್ನೆ)/i.test(lower) &&
    /(kitna|total|hua|एष्टು|ಎಷ್ಟು|कितना)/i.test(lower)
  ) {
    const period: ParsedIntent['period'] = /(kal|कल|ನಿನ್ನೆ)/i.test(lower)
      ? 'yesterday'
      : /(mahine|month|महीने|ತಿಂಗಳ)/i.test(lower)
        ? 'this_month'
        : 'this_week';
    return {
      kind: 'ask_period_summary',
      rawText: rawTranscript,
      period,
      items: [],
      uncertainFields: [],
    };
  }

  // 6a. Today's total ("Aaj ka total kitna hua?", "ಇಂದಿನ ಒಟ್ಟು ಎಷ್ಟು")
  if (
    lower.includes('aaj ka') ||
    lower.includes('aaj kitna') ||
    lower.includes('आज का') ||
    lower.includes('आज कितना') ||
    lower.includes('ಇಂದಿನ ಒಟ್ಟು') ||
    lower.includes('ಇಂದು ಎಷ್ಟು') ||
    lower.includes("today's total") ||
    lower.includes('today total')
  ) {
    return { kind: 'ask_today_total', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  // 6b. Top dues ("Sabse zyada udhaar kisne liya?", "ಹೆಚ್ಚು ಬಾಕಿ")
  if (
    lower.includes('sabse zyada') ||
    lower.includes('sabse jyada') ||
    lower.includes('सबसे ज़्यादा') ||
    lower.includes('सबसे ज्यादा') ||
    lower.includes('ಹೆಚ್ಚು ಬಾಕಿ') ||
    lower.includes('top dues')
  ) {
    return { kind: 'ask_top_dues', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  // 6b-ii. Mark reminder as sent ("Sunita ko bhej diya")
  if (
    /(bhej diya|भेज दिया|ಕಳುಹಿಸಿದ್ದೇನೆ|sent)/i.test(lower) &&
    !/(kannada|hindi|ಭಾಷೆ|language)/i.test(lower)
  ) {
    const cust = extractCustomerBeforePostposition(textWithDigits);
    return {
      kind: 'mark_reminder_sent',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      items: [],
      uncertainFields: cust ? [] : ['customer'],
    };
  }

  // 6c. Reminders question or prepare reminder ("Kisko yaad dilana hai?" vs "Suresh ko yaad dilao")
  if (
    lower.includes('yaad dila') ||
    lower.includes('याद दिला') ||
    lower.includes('ನೆನಪಿಸ') ||
    lower.includes('remind')
  ) {
    if (
      lower.includes('sabko') ||
      lower.includes('सबको') ||
      lower.includes('ಎಲ್ಲರಿಗೂ') ||
      lower.includes('all ')
    ) {
      return { kind: 'prepare_all_reminders', rawText: rawTranscript, items: [], uncertainFields: [] };
    }
    if (
      lower.includes('kisko') ||
      lower.includes('kis ko') ||
      lower.includes('किसको') ||
      lower.includes('किसे') ||
      lower.includes('ಯಾರಿಗೆ') ||
      lower.includes('who')
    ) {
      return { kind: 'ask_reminders', rawText: rawTranscript, items: [], uncertainFields: [] };
    }
    const cust = extractCustomerBeforePostposition(textWithDigits);
    if (cust) {
      return {
        kind: 'prepare_reminder',
        rawText: rawTranscript,
        customerQuery: cust,
        items: [],
        uncertainFields: [],
      };
    }
    return { kind: 'ask_reminders', rawText: rawTranscript, items: [], uncertainFields: [] };
  }

  // 6d. Balance / Total outstanding ("Ramesh ka kitna baaki hai?", "Kul kitna baaki hai?")
  if (
    lower.includes('kitna baaki') ||
    lower.includes('kitna baki') ||
    lower.includes('baaki kitna') ||
    lower.includes('कितना बाकी') ||
    lower.includes('बाकी कितना') ||
    lower.includes('ಎಷ್ಟು ಬಾಕಿ') ||
    lower.includes('ಬಾಕಿ ಎಷ್ಟು') ||
    lower.includes('balance')
  ) {
    if (lower.startsWith('kul ') || lower.startsWith('कुल ') || lower.startsWith('ಒಟ್ಟು ') || lower.startsWith('total ')) {
      return { kind: 'ask_total_outstanding', rawText: rawTranscript, items: [], uncertainFields: [] };
    }
    const cust =
      extractCustomerBeforePostposition(textWithDigits) ||
      cleanCustomerSpan(
        textWithDigits
          .replace(/ka kitna baaki hai|ka kitna baki hai|kitna baaki hai|baaki kitna|का कितना बाकी है|कितना बाकी है|ಬಾಕಿ ಎಷ್ಟು|ಎಷ್ಟು ಬಾಕಿ|ಅವರ ಬಾಕಿ|balance/gi, '')
          .trim(),
      );
    return {
      kind: cust ? 'ask_balance' : 'ask_total_outstanding',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      items: [],
      uncertainFields: [],
    };
  }

  // 6e. Navigation / Open customer account ("Ramesh ka account dikhao", "Activity dikhao")
  if (
    lower.includes('dikhao') ||
    lower.includes('kholo') ||
    lower.includes('दिखाओ') ||
    lower.includes('खोलो') ||
    lower.includes('ತೋರಿಸಿ') ||
    lower.includes('ತೆರೆಯಿರಿ') ||
    lower.includes('open ')
  ) {
    if (lower.includes('activity') || lower.includes('हिसाब') || lower.includes('ಚಟುವಟಿಕೆ')) {
      return { kind: 'navigate', rawText: rawTranscript, targetRoute: '/app/activity', items: [], uncertainFields: [] };
    }
    if (lower.includes('setting') || lower.includes('सेटिंग') || lower.includes('ಸೆಟ್ಟಿಂಗ್')) {
      return { kind: 'navigate', rawText: rawTranscript, targetRoute: '/app/settings', items: [], uncertainFields: [] };
    }
    if (lower.includes('insight') || lower.includes('रिपोर्ट') || lower.includes('ವರದಿ')) {
      return { kind: 'navigate', rawText: rawTranscript, targetRoute: '/app/insights', items: [], uncertainFields: [] };
    }
    if (lower.includes('home') || lower.includes('होम') || lower.includes('ಮುಖಪುಟ')) {
      return { kind: 'navigate', rawText: rawTranscript, targetRoute: '/app/home', items: [], uncertainFields: [] };
    }
    if (lower.includes('customer') || lower.includes('ग्राहक') || lower.includes('ಗ್ರಾಹಕ')) {
      return { kind: 'navigate', rawText: rawTranscript, targetRoute: '/app/customers', items: [], uncertainFields: [] };
    }
    if (lower.includes('remind') || lower.includes('याद') || lower.includes('ನೆನಪ')) {
      return { kind: 'navigate', rawText: rawTranscript, targetRoute: '/app/remind', items: [], uncertainFields: [] };
    }
    const cust =
      extractCustomerBeforePostposition(textWithDigits) ||
      cleanCustomerSpan(
        textWithDigits
          .replace(/ka account|ka khata|ka hisaab|का अकाउंट|का खाता|ಖಾತೆ|dikhao|kholo|दिखाओ|खोलो|ತೋರಿಸಿ|open/gi, '')
          .trim(),
      );
    if (cust) {
      return {
        kind: 'ask_customer_history',
        rawText: rawTranscript,
        customerQuery: cust,
        items: [],
        uncertainFields: [],
      };
    }
  }

  // 7. Part-payment sale ("Ramesh ko 500 ka saman, 200 diye, baaki udhaar")
  const hasPaymentWord = containsAny(lower, PAYMENT_TRIGGERS);
  const hasCreditWord = containsAny(lower, CREDIT_TRIGGERS);
  const hasCashWord = containsAny(lower, CASH_TRIGGERS);

  if (hasPaymentWord && (hasCreditWord || lower.includes('baaki') || lower.includes('बाकी') || lower.includes('ಬಾಕಿ'))) {
    const allNums = Array.from(textWithDigits.matchAll(/\b(\d+(?:\.\d+)?)\b/g)).map((m) => Number(m[1]));
    if (allNums.length >= 2) {
      const totalAmount = Math.max(allNums[0], allNums[1]);
      const paidNow = Math.min(allNums[0], allNums[1]);
      const cust = extractCustomerBeforePostposition(textWithDigits);
      const { items } = extractAmountAndItems(textWithDigits, cust);
      return {
        kind: 'part_payment_sale',
        rawText: rawTranscript,
        customerQuery: cust || undefined,
        amountRupees: totalAmount,
        paidNowRupees: paidNow,
        items,
        uncertainFields: cust ? [] : ['customer'],
      };
    }
  }

  // 8. Payment received ("Ramesh ne 100 rupaye diye", "Suresh ne poora chuka diya")
  if (hasPaymentWord && !hasCreditWord && !hasCashWord) {
    const isFull = containsAny(lower, FULL_PAYMENT_TRIGGERS);
    const cust =
      extractCustomerBeforePostposition(textWithDigits) ||
      extractLeadingNameBeforeNumberOrVerb(textWithDigits);
    const { amountRupees } = extractAmountAndItems(textWithDigits, cust);

    const uncertain: ParsedIntent['uncertainFields'] = [];
    if (!cust) uncertain.push('customer');
    if (!isFull && amountRupees === undefined) uncertain.push('amount');

    return {
      kind: 'payment',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      amountRupees,
      isFullPayment: isFull,
      items: [],
      uncertainFields: uncertain,
    };
  }

  // 9. Cash sale or Credit sale
  if (hasCashWord || hasCreditWord || /\b(ko|को|ಗೆ)\b/i.test(textWithDigits)) {
    const isCash = hasCashWord && !hasCreditWord;
    const cust = extractCustomerBeforePostposition(textWithDigits);
    const { amountRupees, items } = extractAmountAndItems(textWithDigits, cust);

    const uncertain: ParsedIntent['uncertainFields'] = [];
    if (!hasCashWord && !hasCreditWord) {
      // Defaulted to credit because of "Ramesh ko 100", mark type mildly inferred if desired
    }
    if (!isCash && !cust) uncertain.push('customer');
    if (amountRupees === undefined) uncertain.push('amount');

    return {
      kind: isCash ? 'cash_sale' : 'credit_sale',
      rawText: rawTranscript,
      customerQuery: cust || undefined,
      amountRupees,
      items,
      uncertainFields: uncertain,
    };
  }

  // 9b. Ordinal option pick ("pehla", "dusra") inside a disambiguation
  const ordinalMatch = cleanSingleToken.match(
    /^(pehla|pehli|pahila|dusra|dusri|doosra|तीसरा|ಮೊದಲನೆ|ಎರಡನೆ|first|second|third)$/i,
  );
  if (ordinalMatch) {
    const ordinals: Record<string, number> = {
      pehla: 0, pehli: 0, pahila: 0, first: 0, 'तीसरा': 2, 'ಮೊದಲನೆ': 0, 'ಎರಡನೆ': 1,
      dusra: 1, dusri: 1, doosra: 1, second: 1, third: 2,
    };
    return {
      kind: 'pick_option',
      rawText: rawTranscript,
      pickIndex: ordinals[ordinalMatch[1].toLowerCase()] ?? 0,
      items: [],
      uncertainFields: [],
    };
  }

  // 10. Short single-value replies (used when answering "How many rupees?" or "For whom?" or "Ramesh or Rakesh?")
  // Handled by dialogueController first if a clarification is active; otherwise unknown.
  return {
    kind: 'unknown',
    rawText: rawTranscript,
    items: [],
    uncertainFields: [],
  };
}

function parseCorrection(rawTranscript: string, textWithDigits: string): ParsedIntent {
  const cleaned = textWithDigits
    .replace(/^(nahi\s+nahi|नहीं\s+नहीं|ಇಲ್ಲ\s+ಇಲ್ಲ|no\s+no)[,\s]*/i, '')
    .replace(/(kar\s*do|kardo|कर\s*दो|ಮಾಡಿ)[.!?।]*$/i, '')
    .trim();

  // Pattern A: "Ramesh nahi, Rakesh"
  const swapMatch = cleaned.match(/^([a-zA-Z\u0900-\u097F\u0C80-\u0CFF]+)\s+(?:nahi|नहीं|ಇಲ್ಲ)[,\s]+([a-zA-Z\u0900-\u097F\u0C80-\u0CFF]+)$/i);
  if (swapMatch) {
    return {
      kind: 'correction',
      rawText: rawTranscript,
      customerQuery: swapMatch[1],
      secondCustomerQuery: swapMatch[2],
      items: [],
      uncertainFields: [],
    };
  }

  // Pattern B: Item quantity correction ("chawal 3 kilo", "3 kilo chawal", "atta 3 kilo")
  const { amountRupees, items } = extractAmountAndItems(cleaned, undefined, true);
  return {
    kind: 'correction',
    rawText: rawTranscript,
    amountRupees,
    items,
    uncertainFields: [],
  };
}

function extractCustomerBeforePostposition(text: string): string | undefined {
  // Matches words before ko / ne / ka / ke / को / ने / का / के / ಗೆ / ಅವರು / ಅವರ
  const match = text.match(
    /^(.+?)\s+(?:ko|ne|ka|ke|se|ge|को|ने|का|के|से|ಗೆ|ಅವರು|ಅವರ)\b/i,
  );
  if (match && match[1]) {
    const candidate = cleanCustomerSpan(match[1]);
    if (candidate && !/^\d+$/.test(candidate)) {
      return candidate;
    }
  }
  // Kannada suffix attached directly: "ರಮೇಶ್‌ಗೆ" or "ರಮೇಶ್ ಗೆ"
  const knSuffix = text.match(/^(\S+?)(?:ಗೆ|ಅವರು)\s+/);
  if (knSuffix && knSuffix[1]) {
    return cleanCustomerSpan(knSuffix[1]);
  }
  return undefined;
}

function extractLeadingNameBeforeNumberOrVerb(text: string): string | undefined {
  const match = text.match(/^([a-zA-Z\u0900-\u097F\u0C80-\u0CFF]+)\s+(?:\d+|poora|pura|पूरा|ಪೂರ್ತಿ)/i);
  if (match && match[1]) {
    const cand = cleanCustomerSpan(match[1]);
    if (cand && !CREDIT_TRIGGERS.includes(cand.toLowerCase()) && !CASH_TRIGGERS.includes(cand.toLowerCase())) {
      return cand;
    }
  }
  return undefined;
}

function extractAmountAndItems(
  textWithDigits: string,
  customerQuery?: string,
  isCorrection = false,
): { amountRupees?: number; items: EventItem[] } {
  let working = textWithDigits;

  // Strip customer prefix + postposition
  if (customerQuery) {
    const escaped = customerQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    working = working.replace(
      new RegExp(`^${escaped}\\s*(?:ko|ne|ka|ke|को|ने|का|के|ಗೆ|ಅವರು)?\\s*`, 'i'),
      '',
    );
  }

  // Strip trailing intent markers
  working = working
    .replace(/\b(udhaar|udhar|cash|nakad|nagad|credit|diye|diya|de diye|क्रेडिट|उधार|नकद|दिए|दिया|ಉದ್ರಿ|ಸಾಲ|ನಗದು|ಕ್ಯಾಶ್|ಕೊಟ್ಟರು)\b/gi, ' ')
    .replace(/[?!।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Find explicit rupee amount first: "<num> rupaye/rupees/ka/रुपये/ರೂಪಾಯಿ"
  let amountRupees: number | undefined;
  const explicitRupeeRegex = /(\d+(?:\.\d+)?)\s*(?:rupaye|rupaya|rupees|rupee|rs|रुपये|रुपया|ರೂಪಾಯಿ|ರೂ)\b/i;
  const explicitMatch = working.match(explicitRupeeRegex);

  if (explicitMatch) {
    amountRupees = Number(explicitMatch[1]);
    working = working.replace(explicitMatch[0], ' ');
  } else if (!isCorrection) {
    // Check "<num> ka <item>" (e.g. "50 ka doodh" or "50 ರ ಹಾಲು")
    const numKaMatch = working.match(/\b(\d+(?:\.\d+)?)\s*(?:ka|ke|ki|का|के|की|ರ)\s+/i);
    if (numKaMatch) {
      amountRupees = Number(numKaMatch[1]);
      working = working.replace(numKaMatch[0], ' ');
    } else {
      // Look for standalone number NOT immediately followed by a unit
      const tokens = working.split(/[\s,]+/).filter(Boolean);
      for (let i = tokens.length - 1; i >= 0; i--) {
        if (/^\d+(?:\.\d+)?$/.test(tokens[i])) {
          const nextTok = (tokens[i + 1] ?? '').toLowerCase();
          const prevTok = (tokens[i - 1] ?? '').toLowerCase();
          if (!(nextTok in UNIT_ALIASES) && !(prevTok in UNIT_ALIASES)) {
            amountRupees = Number(tokens[i]);
            tokens.splice(i, 1);
            working = tokens.join(' ');
            break;
          }
        }
      }
    }
  } else {
    // In correction mode: if there's ONLY a standalone number without unit (e.g. "220 kar do"), treat as amount
    const tokens = working.split(/[\s,]+/).filter(Boolean);
    const hasUnit = tokens.some((t) => t.toLowerCase() in UNIT_ALIASES);
    if (!hasUnit && tokens.length === 1 && /^\d+(?:\.\d+)?$/.test(tokens[0])) {
      amountRupees = Number(tokens[0]);
      working = '';
    }
  }

  // Parse remaining segments into items (split by ',', 'aur', 'और', 'ಮತ್ತು', 'and')
  const rawSegments = working
    .split(/,|\b(?:aur|and|और|ಮತ್ತು)\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: EventItem[] = [];
  for (const seg of rawSegments) {
    const segTokens = seg
      .split(/\s+/)
      .filter((t) => {
        const lower = t.toLowerCase().replace(/[.,!?।:;]+$/, '');
        return t && !CURRENCY_STOPWORDS.has(lower) && !NON_ITEM_WORDS.has(lower);
      });
    if (segTokens.length === 0) continue;

    let qty: number | undefined;
    let unit: string | undefined;
    const nameParts: string[] = [];

    for (let i = 0; i < segTokens.length; i++) {
      const tok = segTokens[i];
      const lowerTok = tok.toLowerCase();
      if (/^\d+(?:\.\d+)?$/.test(tok) && qty === undefined) {
        qty = Number(tok);
      } else if (lowerTok in UNIT_ALIASES && unit === undefined) {
        unit = UNIT_ALIASES[lowerTok];
      } else {
        nameParts.push(tok);
      }
    }

    const itemName = nameParts.join(' ').trim();
    if (itemName) {
      items.push({ name: itemName, qty, unit });
    }
  }

  return { amountRupees, items };
}
