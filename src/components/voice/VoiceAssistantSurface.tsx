import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Send,
  ShieldCheck,
  Terminal,
  Volume2,
} from 'lucide-react';
import { TRY_SAYING_HOME } from '@/i18n/translations';
import { AudioLevelMeter, MicButton } from '@/components/ui/MicButton';
import { Button, CustomerAvatar } from '@/components/ui/Primitives';
import { useLedger } from '@/state/LedgerContext';
import { EditPendingSheet } from './EditPendingSheet';
import { UnderstandingCard } from './UnderstandingCard';

export function VoiceAssistantSurface({ compactHeader = false }: { compactHeader?: boolean }) {
  const {
    t,
    uiLanguage,
    store,
    micState,
    micLevel,
    liveTranscript,
    pendingAction,
    clarification,
    assistantReply,
    preselectedCustomerId,
    setPreselectedCustomerId,
    speechUnavailable,
    voiceMissingNotice,
    speechEngineLabel,
    sttLatencyMs,
    consecutiveFailures,
    devTraces,
    toggleMic,
    runUtterance,
    answerClarificationWithCustomer,
    confirmCreateProposedCustomer,
    discardPending,
    speakArbitrary,
    setHelpSheetOpen,
  } = useLedger();

  const [typedText, setTypedText] = useState('');
  const [editPendingOpen, setEditPendingOpen] = useState(false);
  const [devExpanded, setDevExpanded] = useState(true);

  const preselectedCustomer = preselectedCustomerId
    ? store.customers.find((c) => c.id === preselectedCustomerId)
    : undefined;

  const showTypedBox = store.settings.typedBox || speechUnavailable || consecutiveFailures >= 2;
  const quickExamples = TRY_SAYING_HOME[uiLanguage];

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedText.trim()) return;
    const cmd = typedText.trim();
    setTypedText('');
    runUtterance(cmd, { simulated: false, customerId: preselectedCustomerId });
  };

  const micStatusLabel =
    micState === 'listening'
      ? t('listening')
      : micState === 'thinking'
        ? t('understanding')
        : micState === 'speaking'
          ? t('speakingTapToStop')
          : t('tapToSpeak');

  return (
    <div className="flex flex-col gap-4">
      {!compactHeader && (
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-ink">{t('voiceAssistant')}</h2>
            <p className="text-xs text-text-muted flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-green shrink-0" />
              {t('nothingSavedCue')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHelpSheetOpen(true)}
            className="min-h-[40px] px-3 rounded-full bg-paper-dark text-ink text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-gold-soft cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            Help
          </button>
        </div>
      )}

      {preselectedCustomer && (
        <div className="flex items-center justify-between px-3 py-2 rounded-[12px] bg-gold-soft border border-gold/50 text-xs font-semibold text-ink">
          <span>Recording for: {preselectedCustomer.name}</span>
          <button
            type="button"
            onClick={() => setPreselectedCustomerId(undefined)}
            className="underline cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Mic centerpiece + level meter + live transcript */}
      <div className="rounded-[20px] bg-white border border-mist p-4 flex flex-col items-center text-center gap-2.5 shadow-[var(--shadow-card)]">
        <MicButton
          state={micState}
          size="xl"
          label={micStatusLabel}
          onClick={() => toggleMic({ customerId: preselectedCustomerId })}
        />
        <div className="text-sm font-bold text-ink">{micStatusLabel}</div>
        {micState === 'listening' && <AudioLevelMeter active={true} level={micLevel} />}
        <div className="text-[11px] font-semibold text-text-muted flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-paper-dark">{speechEngineLabel}</span>
          {sttLatencyMs !== undefined && <span>{sttLatencyMs} ms</span>}
        </div>
        {liveTranscript && (
          <p className="text-sm text-ink bg-paper px-3 py-2 rounded-[12px] border border-mist w-full">
            “{liveTranscript}”
          </p>
        )}
        {speechUnavailable && (
          <p className="text-xs text-text-muted bg-paper-dark/80 px-3 py-2 rounded-[10px]">
            {t('speechUnavailableBanner')}
          </p>
        )}
      </div>

      {/* Clarification prompt card ("Ramesh or Rakesh?", "New customer Anil?", missing amount/customer) */}
      {clarification && (
        <div className="rounded-[20px] bg-white border-2 border-gold p-4 space-y-3 shadow-[var(--shadow-card)]">
          <p className="text-base font-bold text-ink">{clarification.promptText}</p>

          {clarification.kind === 'disambiguate_customer' && clarification.candidates && (
            <div className="grid grid-cols-2 gap-2.5">
              {clarification.candidates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => answerClarificationWithCustomer(cand)}
                  className="min-h-[52px] px-3 py-2 rounded-[14px] bg-gold-soft hover:bg-gold border border-gold text-ink font-bold flex items-center gap-2 cursor-pointer"
                >
                  <CustomerAvatar name={cand.name} size="sm" />
                  <span>{cand.name}</span>
                </button>
              ))}
            </div>
          )}

          {clarification.kind === 'confirm_new_customer' && (
            <div className="flex gap-2.5">
              <Button
                variant="primary"
                size="md"
                fullWidth
                onClick={confirmCreateProposedCustomer}
              >
                {t('yes')} — Add {clarification.proposedCustomerName}
              </Button>
              <Button variant="secondary" size="md" onClick={discardPending}>
                {t('no')}
              </Button>
            </div>
          )}

          {clarification.kind === 'ask_amount' && (
            <div className="flex flex-wrap gap-2">
              {[50, 100, 200, 500].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => runUtterance(`${amt} rupaye`, { simulated: false })}
                  className="min-h-[44px] px-4 rounded-full bg-gold-soft border border-gold font-bold font-money text-ink cursor-pointer"
                >
                  ₹{amt}
                </button>
              ))}
            </div>
          )}

          {clarification.kind === 'ask_customer' && (
            <div className="flex flex-wrap gap-2">
              {store.customers.slice(0, 5).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => answerClarificationWithCustomer(c)}
                  className="min-h-[44px] px-3.5 rounded-full bg-paper border border-mist hover:border-gold font-semibold text-sm text-ink cursor-pointer"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pending Confirmation Card */}
      {pendingAction && (
        <UnderstandingCard
          pending={pendingAction}
          onEditOpen={() => setEditPendingOpen(true)}
        />
      )}

      {/* Spoken / Answer Reply Banner */}
      {assistantReply && !pendingAction && !clarification && (
        <div
          className={`rounded-[20px] p-4 border shadow-[var(--shadow-card)] space-y-2 ${
            assistantReply.tone === 'success'
              ? 'bg-green-soft border-green/40 text-ink'
              : assistantReply.tone === 'warning' || assistantReply.tone === 'error'
                ? 'bg-gold-soft border-gold text-ink'
                : 'bg-white border-mist text-ink'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-text-muted">
              {assistantReply.title}
            </span>
            {assistantReply.spokenText && (
              <button
                type="button"
                aria-label="Play reply aloud"
                onClick={() => speakArbitrary(assistantReply.spokenText)}
                className="w-9 h-9 rounded-full bg-white/80 flex items-center justify-center text-ink hover:bg-white cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-lg font-semibold leading-snug">{assistantReply.body}</p>

          {assistantReply.suggestions && assistantReply.suggestions.length > 0 && (
            <div className="pt-2 flex flex-col gap-1.5">
              {assistantReply.suggestions.map((sug, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => runUtterance(sug, { simulated: true })}
                  className="text-left text-xs font-semibold px-3 py-2 rounded-[10px] bg-white border border-mist hover:border-gold text-ink cursor-pointer"
                >
                  “{sug}”
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {voiceMissingNotice && (
        <p className="text-xs text-text-muted text-center px-2">
          {t('voiceNotInstalled')}
        </p>
      )}

      {/* Typed Command Fallback + Quick Example Chips */}
      {showTypedBox && (
        <div className="space-y-2.5 pt-1">
          <form onSubmit={handleTypedSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={t('typeCommandPlaceholder')}
              className="flex-1 min-h-[48px] px-3.5 rounded-[12px] bg-white border-2 border-mist focus:border-ink text-sm text-ink outline-none min-w-0"
            />
            <Button
              type="submit"
              variant="secondary"
              size="md"
              disabled={!typedText.trim()}
              aria-label={t('sendCommand')}
            >
              <Send className="w-4 h-4" />
              <span>{t('sendCommand')}</span>
            </Button>
          </form>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-text-muted">
              {t('trySaying')}:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickExamples.map((ex, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    runUtterance(ex.utterance, {
                      simulated: true,
                      customerId: preselectedCustomerId,
                    })
                  }
                  className="text-left text-xs font-medium px-3 py-2 rounded-[12px] bg-white border border-mist hover:border-gold hover:bg-gold-soft/40 text-ink transition-colors cursor-pointer"
                >
                  “{ex.utterance}”
                </button>
              ))}
              {pendingAction && (
                <button
                  type="button"
                  onClick={() =>
                    runUtterance('nahi nahi, chawal teen kilo kar do', {
                      simulated: true,
                    })
                  }
                  className="text-left text-xs font-semibold px-3 py-2 rounded-[12px] bg-gold-soft border border-gold text-ink cursor-pointer"
                >
                  “nahi nahi, chawal teen kilo kar do”
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {compactHeader && (
        <p className="text-xs text-text-muted text-center flex items-center justify-center gap-1 pt-1">
          <ShieldCheck className="w-3.5 h-3.5 text-green shrink-0" />
          {t('nothingSavedCue')}
        </p>
      )}

      {/* Developer Panel (when enabled in Settings) */}
      {store.settings.devPanel && (
        <div className="rounded-[16px] bg-ink text-white p-3.5 text-xs space-y-2 mt-2">
          <button
            type="button"
            onClick={() => setDevExpanded((v) => !v)}
            className="w-full flex items-center justify-between font-bold text-gold cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="w-4 h-4" />
              Developer Pipeline Timeline ({devTraces.length}/20)
            </span>
            {devExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {devExpanded && (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pt-1">
              {devTraces.length === 0 ? (
                <p className="text-white/60">Speak or tap a phrase to inspect pipeline stages.</p>
              ) : (
                devTraces.map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-[10px] bg-ink-2 p-2.5 space-y-1 border border-white/10"
                  >
                    <div className="font-semibold text-gold">“{tr.transcript}”</div>
                    <div className="text-white/80 font-mono text-[11px] break-all">
                      intent: {JSON.stringify({ kind: tr.intent.kind, cust: tr.intent.customerQuery, amt: tr.intent.amountRupees, items: tr.intent.items })}
                    </div>
                    {tr.validationNotes.length > 0 && (
                      <div className="text-white/75">
                        notes: {tr.validationNotes.join(' | ')}
                      </div>
                    )}
                    {tr.pendingSummary && (
                      <div className="text-amber-300">staged: {tr.pendingSummary}</div>
                    )}
                    {tr.committedEventIds && (
                      <div className="text-emerald-300">
                        committed: {tr.committedEventIds.join(', ')}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <EditPendingSheet
        open={editPendingOpen}
        onClose={() => setEditPendingOpen(false)}
        pending={pendingAction}
      />
    </div>
  );
}
