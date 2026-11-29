/** Quick offline smoke test for the deterministic voice pipeline. */
import { parseUtterance } from '../src/voice/ruleParser';
import { processUtteranceInContext } from '../src/voice/dialogueController';
import { createSeedData } from '../src/lib/seedData';
import { verifyLedger } from '../src/lib/ledgerEngine';
import { sanitizeTranscript } from '../src/lib/hallucination';

const seed = createSeedData();
const cases: Array<[string, string]> = [
  ['Arjun ko 250 udhaar', 'credit_sale'],
  ['Cash sale 100 rupaye', 'cash_sale'],
  ['Sunita ne 475 diye', 'payment'],
  ['Kiran ka 85 maaf kar do', 'writeoff'],
  ['Arjun ka pichla entry cancel', 'undo'],
  ['Naya customer Anil jodo', 'add_customer'],
  ['Arjun ka kitna baaki hai?', 'ask_balance'],
  ['Aaj ka total kitna hua?', 'ask_today_total'],
  ['Is hafte kitna?', 'ask_period_summary'],
  ['pichle 5 entry sunao', 'ask_customer_history'],
  ['Sunita ka pichla payment kab hua?', 'ask_last_payment'],
  ['aaj ka brief', 'daily_brief'],
  ['Sabko yaad dilao', 'prepare_all_reminders'],
  ['Sunita ko bhej diya', 'mark_reminder_sent'],
  ['Sunita ko Kannada mein bhejo', 'set_customer_language'],
  ['Arjun ka number 9845012345', 'set_phone'],
  ['Ramesh nahi, Rakesh', 'correction'],
  ['phir se bolo', 'repeat'],
  ['ruko', 'stop'],
  ['Kannada mein bolo', 'switch_language'],
];

let failed = 0;
for (const [text, expected] of cases) {
  const parsed = parseUtterance(text);
  const ok = parsed.kind === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text} -> ${parsed.kind} (expected ${expected})`);
}

const clean = sanitizeTranscript('[BLANK_AUDIO] <think>foo</think> Arjun ko 250 udhaar');
console.log(`sanitize -> ${clean}`);
if (clean !== 'Arjun ko 250 udhaar') failed += 1;

const outcome = await processUtteranceInContext('Ramesh ko 250 udhaar', {
  customers: seed.customers,
  events: seed.events,
  voiceLocale: 'hi',
  uiLanguage: 'en',
  pending: null,
  clarification: null,
  fastMode: true,
});
console.log(`dialogue -> ${outcome.nextPending?.kind ?? outcome.reply?.title ?? 'none'}`);
if (!outcome.nextPending || outcome.nextPending.amountPaise !== 25000) failed += 1;

const verification = verifyLedger(seed.events);
console.log(`ledger integrity -> ${verification.ok ? 'ok' : verification.errors.join('; ')}`);
if (!verification.ok) failed += 1;

console.log(failed === 0 ? '\nAll smoke checks passed.' : `\n${failed} smoke check(s) failed.`);
process.exitCode = failed === 0 ? 0 : 1;
