import React from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/Primitives';

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  return (
    <div className="min-h-screen bg-paper text-ink p-4 sm:p-8">
      <div className="max-w-2xl mx-auto space-y-5">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-bold text-ink hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Bol Khata
        </Link>

        <Card className="p-6 sm:p-8 space-y-4">
          <div className="w-11 h-11 rounded-full bg-gold-soft text-ink flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-3xl font-bold text-ink">
            {kind === 'privacy' ? 'Privacy Policy (Prototype)' : 'Terms of Use (Prototype)'}
          </h1>
          {kind === 'privacy' ? (
            <div className="space-y-3 text-base text-text-muted">
              <p>
                <strong className="text-ink">Local-only data:</strong> In this Bol Khata
                prototype, all customers, ledger entries, and settings live exclusively in
                your browser’s <code>localStorage</code>. Nothing is uploaded to a server.
              </p>
              <p>
                <strong className="text-ink">Zero audio storage:</strong> When you tap the
                microphone, a short recording is sent to the local Whisper speech model
                through this app’s API, transcribed, and immediately discarded. Audio
                recordings are never stored.
              </p>
              <p>
                <strong className="text-ink">WhatsApp reminders:</strong> Clicking WhatsApp
                opens your own WhatsApp app or web tab with a pre-filled draft. Bol Khata
                never sends messages automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-base text-text-muted">
              <p>
                Bol Khata is an interactive product prototype demonstrating a voice-first
                credit ledger for small shopkeepers.
              </p>
              <p>
                All arithmetic is computed deterministically in integer paise, and history
                is strictly append-only. Because data is stored in browser storage, please
                export JSON/CSV backups from Settings before clearing browser data.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
