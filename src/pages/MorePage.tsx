import React, { useRef, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  Download,
  HelpCircle,
  LogOut,
  Settings,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button, Card } from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { validateBackupJson, type BackupValidationResult } from '@/lib/ledgerEngine';
import { useLedger } from '@/state/LedgerContext';

export function MorePage() {
  const {
    store,
    t,
    logout,
    setHelpSheetOpen,
    replaceFromBackup,
    pushToast,
  } = useLedger();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<BackupValidationResult | null>(null);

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
    pushToast({ message: 'JSON backup exported', tone: 'success' });
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = validateBackupJson(String(reader.result || ''));
      if (!res.valid) {
        pushToast({ message: res.error || 'Invalid backup file', tone: 'error' });
      } else {
        setImportPreview(res);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const rows = [
    {
      icon: BarChart3,
      label: t('insights'),
      desc: 'Daily sales, aging report & slowest payers',
      onClick: () => navigate('/app/insights'),
    },
    {
      icon: Settings,
      label: t('settings'),
      desc: 'Shop profile, language, voice speed, text size & reset',
      onClick: () => navigate('/app/settings'),
    },
    {
      icon: HelpCircle,
      label: t('helpWhatCanISay'),
      desc: 'Grouped voice command examples you can tap to try',
      onClick: () => setHelpSheetOpen(true),
    },
    {
      icon: Download,
      label: t('exportData'),
      desc: 'Download full ledger backup to your device',
      onClick: handleExportJson,
    },
    {
      icon: Upload,
      label: t('importData'),
      desc: 'Restore ledger from a JSON backup file',
      onClick: () => fileRef.current?.click(),
    },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl sm:text-3xl font-bold text-ink">{t('tabMore')}</h1>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        onChange={handleFilePicked}
        className="hidden"
      />

      <Card className="divide-y divide-mist p-0 overflow-hidden">
        {rows.map((row, idx) => {
          const Icon = row.icon;
          return (
            <button
              key={idx}
              type="button"
              onClick={row.onClick}
              className="w-full text-left p-4 hover:bg-paper/70 flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-[14px] bg-paper-dark text-ink flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-base text-ink">{row.label}</div>
                  <div className="text-xs text-text-muted truncate">{row.desc}</div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-text-muted shrink-0" />
            </button>
          );
        })}
      </Card>

      <Button
        variant="secondary"
        fullWidth
        onClick={() => {
          logout();
          navigate('/');
        }}
        className="!text-chili !border-chili/30"
      >
        <LogOut className="w-5 h-5" />
        <span>{t('logout')}</span>
      </Button>

      <ResponsiveSheet
        open={importPreview !== null}
        onClose={() => setImportPreview(null)}
        title="Confirm Backup Import"
      >
        {importPreview?.summary && importPreview.data && (
          <div className="space-y-4">
            <p className="text-sm text-text-muted">
              Importing this backup will replace the current browser ledger with:
            </p>
            <div className="p-4 rounded-[16px] bg-white border border-mist space-y-1.5 text-sm">
              <div>
                Shop: <strong>{importPreview.summary.shopName}</strong>
              </div>
              <div>
                Customers: <strong>{importPreview.summary.customerCount}</strong>
              </div>
              <div>
                Ledger Events: <strong>{importPreview.summary.eventCount}</strong>
              </div>
              <div>
                Total Outstanding:{' '}
                <strong className="font-money">
                  {importPreview.summary.totalOutstandingFormatted}
                </strong>
              </div>
            </div>
            <div className="flex gap-2.5">
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  replaceFromBackup(importPreview.data!);
                  setImportPreview(null);
                }}
              >
                Replace & Import
              </Button>
              <Button variant="secondary" onClick={() => setImportPreview(null)}>
                {t('cancel')}
              </Button>
            </div>
          </div>
        )}
      </ResponsiveSheet>
    </div>
  );
}
