import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Database,
  Download,
  Mic,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  Badge,
  Button,
  Card,
  FilterChip,
  LanguageSwitcher,
  Toggle,
} from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  exportCustomersToCsv,
  exportEventsToCsv,
  validateBackupJson,
  type BackupValidationResult,
} from '@/lib/ledgerEngine';
import { API_BASE, apiUrl } from '@/lib/api';
import { useLedger } from '@/state/LedgerContext';
import type { ShopType, TextSize } from '@/types/ledger';
import { refreshSpeechEngine } from '@/voice/speechCapture';

const SHOP_TYPES: { id: ShopType; label: string }[] = [
  { id: 'kirana', label: 'Kirana' },
  { id: 'vegetables', label: 'Vegetables' },
  { id: 'tea_stall', label: 'Tea stall' },
  { id: 'tailor', label: 'Tailor' },
  { id: 'other', label: 'Other' },
];

export function SettingsPage() {
  const {
    store,
    t,
    uiLanguage,
    setLanguage,
    updateSettings,
    loadSampleData,
    replaceFromBackup,
    resetAllData,
    pushToast,
    speechEngineLabel,
    sttLatencyMs,
    testMicrophone,
    learnedCorrectionsCount,
    clearLearnedCorrections,
  } = useLedger();

  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<BackupValidationResult | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState('');
  const [apiStatus, setApiStatus] = useState<{ llm?: string; stt?: string } | null>(null);
  const [micTest, setMicTest] = useState<{ label: string; busy: boolean }>({ label: '', busy: false });

  useEffect(() => {
    let alive = true;
    fetch(apiUrl('/api/health'), { signal: AbortSignal.timeout(1200) })
      .then((r) => r.json())
      .then((data) => { if (alive) setApiStatus(data); })
      .catch(() => { if (alive) setApiStatus({ llm: 'offline', stt: 'disabled' }); });
    return () => { alive = false; };
  }, []);

  const refreshStatus = async () => {
    await refreshSpeechEngine();
    try {
      const response = await fetch(apiUrl('/api/health'), { signal: AbortSignal.timeout(1200) });
      setApiStatus(await response.json());
    } catch {
      setApiStatus({ llm: 'offline', stt: 'disabled' });
    }
    pushToast({ message: 'Speech engine status refreshed', tone: 'info' });
  };

  const runMicTest = async () => {
    setMicTest({ label: 'Listening… say “Arjun ko 200 udhaar”', busy: true });
    const result = await testMicrophone();
    setMicTest({
      label: result.ok
        ? `Heard: “${result.text}” · ${result.engine}${result.latencyMs ? ` · ${result.latencyMs} ms` : ''}`
        : `Microphone test failed (${result.engine}). Typed commands still work.`,
      busy: false,
    });
  };

  const s = store.settings;

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        customers: store.customers,
        events: store.events,
        reminderLogs: store.reminderLogs,
        settings: store.settings,
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bol-khata-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    updateSettings({ lastExportAt: Date.now() });
    pushToast({ message: 'Exported JSON backup', tone: 'success' });
  };

  const handleExportCsv = () => {
    const csv = exportEventsToCsv(store.events, store.customers, t('walkInCustomer'));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bol-khata-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ message: 'Exported CSV', tone: 'success' });
  };

  const handleExportCustomersCsv = () => {
    const csv = exportCustomersToCsv(store.customers, store.events);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bol-khata-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ message: 'Exported customers CSV', tone: 'success' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const validated = validateBackupJson(String(reader.result || ''));
      if (!validated.valid) {
        pushToast({ message: validated.error || 'Invalid JSON', tone: 'error' });
      } else {
        setImportPreview(validated);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => navigate('/app/more')}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-text-muted hover:text-ink cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('tabMore')}
      </button>

      <h1 className="text-2xl sm:text-3xl font-bold text-ink">{t('settings')}</h1>

      {/* 1. Shop Profile */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-ink">Profile</h2>

        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-bold uppercase text-text-muted mb-1">
              Shop name
            </label>
            <input
              type="text"
              value={s.shopName}
              onChange={(e) => updateSettings({ shopName: e.target.value })}
              className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-white border border-mist text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-text-muted mb-1">
              Owner name
            </label>
            <input
              type="text"
              value={s.ownerName}
              onChange={(e) => updateSettings({ ownerName: e.target.value })}
              className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-white border border-mist text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-text-muted mb-1">
              UPI ID (for WhatsApp reminders)
            </label>
            <input
              type="text"
              value={s.upiId ?? ''}
              onChange={(e) => updateSettings({ upiId: e.target.value })}
              placeholder="shop@upi"
              className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-white border border-mist text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-text-muted mb-1">
              Registered Phone (Read-only)
            </label>
            <input
              type="text"
              readOnly
              value={`+91 ${store.user?.phone ?? ''}`}
              className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-paper border border-mist text-text-muted"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-text-muted mb-1.5">
            Shop Type
          </label>
          <div className="flex flex-wrap gap-2">
            {SHOP_TYPES.map((st) => (
              <FilterChip
                key={st.id}
                active={s.shopType === st.id}
                onClick={() => updateSettings({ shopType: st.id })}
              >
                {st.label}
              </FilterChip>
            ))}
          </div>
        </div>
      </Card>

      {/* 2. Language & Text Size */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-ink">Language & Display</h2>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="font-medium text-ink">App & Voice Language</div>
            <div className="text-xs text-text-muted">
              Switches UI labels, voice recognition, and spoken replies
            </div>
          </div>
          <LanguageSwitcher value={uiLanguage} onChange={setLanguage} />
        </div>

        <div className="pt-2 border-t border-mist">
          <div className="font-medium text-ink mb-2">Text Size</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'normal', label: 'Normal' },
                { id: 'large', label: 'Large' },
                { id: 'xl', label: 'Extra large' },
              ] as { id: TextSize; label: string }[]
            ).map((opt) => (
              <FilterChip
                key={opt.id}
                active={s.textSize === opt.id}
                onClick={() => updateSettings({ textSize: opt.id })}
              >
                {opt.label}
              </FilterChip>
            ))}
          </div>
        </div>
      </Card>

      {/* 3. Voice & Developer Settings */}
      <Card className="space-y-3 divide-y divide-mist">
        <h2 className="text-lg font-bold text-ink pb-1">Voice Assistant</h2>

        <Toggle
          checked={s.speakReplies}
          onChange={(v) => updateSettings({ speakReplies: v })}
          label="Speak replies aloud"
          description="Read confirmations and answers using browser speech synthesis"
        />

        <div className="py-3 space-y-1.5">
          <div className="flex items-center justify-between text-sm font-medium text-ink">
            <span>Speaking speed</span>
            <span className="font-mono font-bold">{s.speechRate.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.75"
            max="1.25"
            step="0.05"
            value={s.speechRate}
            onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
            className="w-full accent-gold"
          />
        </div>

        <Toggle
          checked={s.dailyBriefOnOpen}
          onChange={(v) => updateSettings({ dailyBriefOnOpen: v })}
          label="Speak daily brief on open"
          description="Automatically read overdue summary when opening the app"
        />

        <Toggle
          checked={s.fastMode}
          onChange={(v) => updateSettings({ fastMode: v })}
          label="Fast mode (Understand with built-in rules only)"
          description="Deterministic multi-script rule parser with zero network latency"
        />

        <Toggle
          checked={s.typedBox}
          onChange={(v) => updateSettings({ typedBox: v })}
          label="Show typed command box"
          description="Display quick text input and example chips inside Voice Assistant"
        />

        <Toggle
          checked={s.devPanel}
          onChange={(v) => updateSettings({ devPanel: v })}
          label="Show developer panel"
          description="Inspect transcript, intent JSON, validation notes & event IDs"
        />
      </Card>

      {/* 3b. Speech engine / API status (Ghost Pepper-style STT stack) */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-ink">Speech engine</h2>
        <div>
          <div className="font-medium text-ink mb-1">Local Whisper model only</div>
          <p className="text-xs text-text-muted">
            Browser speech recognition has been removed. The mic records a short clip, the local
            Whisper model transcribes it, and the audio is discarded immediately. Start the Python
            STT service and the API server before using the mic.
          </p>
        </div>

        <div className="p-3 rounded-[14px] bg-paper border border-mist space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">Active engine</span>
            <strong className="text-ink">{speechEngineLabel}</strong>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">API origin</span>
            <strong className="text-ink truncate max-w-[60%]">
              {API_BASE || 'same origin'}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">API health</span>
            <strong className="text-ink">
              {apiStatus
                ? `LLM ${apiStatus.llm ?? '?'} · STT ${apiStatus.stt ?? '?'}`
                : 'Checking…'}
            </strong>
          </div>
          {sttLatencyMs !== undefined && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-muted">Last transcription</span>
              <strong className="text-ink">{sttLatencyMs} ms</strong>
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={micTest.busy}
              onClick={() => void runMicTest()}
            >
              <Mic className="w-4 h-4" />
              Test microphone &amp; speech
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void refreshStatus()}>
              Refresh status
            </Button>
          </div>
          {micTest.label && <p className="text-xs text-text-muted">{micTest.label}</p>}
        </div>

        {learnedCorrectionsCount > 0 && (
          <div className="pt-3 border-t border-mist flex items-center justify-between gap-3">
            <div>
              <div className="font-medium text-ink">
                Learned name corrections ({learnedCorrectionsCount})
              </div>
              <div className="text-xs text-text-muted">
                Misheard names learned from your spoken corrections
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={clearLearnedCorrections}>
              Clear
            </Button>
          </div>
        )}
      </Card>

      {/* 4. Data Backup, Sample Data & Reset */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-ink">Data & Backups</h2>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          className="hidden"
        />
        <div className="grid sm:grid-cols-2 gap-2.5">
          <Button variant="secondary" size="md" onClick={handleExportJson}>
            <Download className="w-4 h-4" />
            Export JSON
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="w-4 h-4" />
            Import JSON
          </Button>
          <Button variant="secondary" size="md" onClick={handleExportCsv}>
            <Download className="w-4 h-4" />
            Export ledger CSV
          </Button>
          <Button variant="secondary" size="md" onClick={handleExportCustomersCsv}>
            <Download className="w-4 h-4" />
            Export customers CSV
          </Button>
          <Button variant="secondary" size="md" onClick={loadSampleData}>
            <Database className="w-4 h-4" />
            Load sample data
          </Button>
        </div>

        <div className="pt-2 border-t border-mist">
          <Button
            variant="destructive"
            size="md"
            onClick={() => {
              setResetText('');
              setResetOpen(true);
            }}
          >
            <Trash2 className="w-4 h-4" />
            Reset all data
          </Button>
        </div>
      </Card>

      {/* 5. Privacy & About */}
      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-green" />
          <h2 className="text-lg font-bold text-ink">Privacy & About</h2>
        </div>
        <p className="text-sm text-text-muted">
          No audio is stored. Your ledger lives in this browser. Clearing browser data
          deletes it, so export a backup regularly.
        </p>
        <Toggle
          checked={s.keepTranscripts}
          onChange={(v) => updateSettings({ keepTranscripts: v })}
          label="Keep spoken text with entries"
          description="Save the recognized sentence text alongside future ledger entries"
        />
        <div className="pt-2 border-t border-mist flex items-center justify-between text-xs text-text-muted">
          <span>Bol Khata v1.0.0</span>
          <Badge variant="new">Prototype</Badge>
        </div>
      </Card>

      {/* Import Validation Confirmation Sheet */}
      <ResponsiveSheet
        open={importPreview !== null}
        onClose={() => setImportPreview(null)}
        title="Confirm JSON Import"
      >
        {importPreview?.summary && importPreview.data && (
          <div className="space-y-4">
            <p className="text-sm text-text-muted">
              Validated backup file. Replace your current ledger with:
            </p>
            <div className="p-4 rounded-[16px] bg-white border border-mist space-y-1 text-sm">
              <div>
                Shop: <strong>{importPreview.summary.shopName}</strong>
              </div>
              <div>
                Customers: <strong>{importPreview.summary.customerCount}</strong>
              </div>
              <div>
                Events: <strong>{importPreview.summary.eventCount}</strong>
              </div>
              <div>
                Outstanding:{' '}
                <strong className="font-money">
                  {importPreview.summary.totalOutstandingFormatted}
                </strong>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  replaceFromBackup(importPreview.data!);
                  setImportPreview(null);
                }}
              >
                Confirm Import
              </Button>
              <Button variant="secondary" onClick={() => setImportPreview(null)}>
                {t('cancel')}
              </Button>
            </div>
          </div>
        )}
      </ResponsiveSheet>

      {/* Reset Confirmation Sheet requiring "RESET" */}
      <ResponsiveSheet
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset All Ledger Data"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink">
            This clears all customers, events, and reminder logs from this browser. Type{' '}
            <strong className="font-mono text-chili">RESET</strong> below to confirm:
          </p>
          <input
            type="text"
            value={resetText}
            onChange={(e) => setResetText(e.target.value)}
            placeholder="Type RESET"
            className="w-full min-h-[50px] px-4 rounded-[12px] bg-white border-2 border-mist focus:border-chili font-mono font-bold text-ink outline-none"
          />
          <div className="flex gap-2.5">
            <Button
              variant="destructive"
              fullWidth
              disabled={resetText.trim() !== 'RESET'}
              onClick={() => {
                resetAllData();
                setResetOpen(false);
              }}
            >
              <RotateCcw className="w-4 h-4" />
              Erase Ledger
            </Button>
            <Button variant="secondary" onClick={() => setResetOpen(false)}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
