import React from 'react';
import { Play } from 'lucide-react';
import { HELP_PHRASES, type ExamplePhrase } from '@/i18n/translations';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { useLedger } from '@/state/LedgerContext';

const CATEGORY_LABELS: Record<ExamplePhrase['category'], string> = {
  sale: 'Record a sale',
  payment: 'Record a payment',
  correction: 'Corrections & undo',
  question: 'Questions',
  reminder: 'Reminders',
  navigation: 'Navigation & customers',
};

export function HelpSheet() {
  const { helpSheetOpen, setHelpSheetOpen, uiLanguage, runUtterance, t } = useLedger();
  const phrases = HELP_PHRASES[uiLanguage];

  const categories: ExamplePhrase['category'][] = [
    'sale',
    'payment',
    'correction',
    'question',
    'reminder',
    'navigation',
  ];

  return (
    <ResponsiveSheet
      open={helpSheetOpen}
      onClose={() => setHelpSheetOpen(false)}
      title={t('helpWhatCanISay')}
      maxWidthClass="lg:max-w-xl"
    >
      <div className="space-y-5">
        <p className="text-sm text-text-muted">
          Tap any example phrase below to run it live in the Voice Assistant.
        </p>

        {categories.map((cat) => {
          const group = phrases.filter((p) => p.category === cat);
          if (group.length === 0) return null;
          return (
            <div key={cat} className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                {CATEGORY_LABELS[cat]}
              </h3>
              <div className="space-y-2">
                {group.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setHelpSheetOpen(false);
                      runUtterance(item.utterance, { simulated: true });
                    }}
                    className="w-full text-left p-3.5 rounded-[16px] bg-white border border-mist hover:border-gold hover:bg-gold-soft/30 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink text-base">
                        “{item.utterance}”
                      </div>
                      <div className="text-xs text-text-muted mt-0.5">
                        {item.description}
                      </div>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-gold-soft text-ink flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 fill-current" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </ResponsiveSheet>
  );
}
