import React, { useEffect, useState } from 'react';
import {
  BellRing,
  BookOpenText,
  Clock,
  HelpCircle,
  Home,
  LogOut,
  MoreHorizontal,
  Users,
} from 'lucide-react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { MicButton } from '@/components/ui/MicButton';
import { Button, LanguageSwitcher } from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { HelpSheet } from '@/components/voice/HelpSheet';
import { ReminderDraftSheet } from '@/components/voice/ReminderDraftSheet';
import { VoiceAssistantSurface } from '@/components/voice/VoiceAssistantSurface';
import { fillTemplate, SPOKEN_TEMPLATES } from '@/i18n/translations';
import { formatSpokenRupees } from '@/lib/money';
import { useLedger } from '@/state/LedgerContext';

export function AppShell() {
  const {
    store,
    metrics,
    isOnline,
    t,
    uiLanguage,
    voiceLocale,
    setLanguage,
    logout,
    micState,
    voiceSheetOpen,
    setVoiceSheetOpen,
    toggleMic,
    setHelpSheetOpen,
    activeReminderCustomerId,
    setActiveReminderCustomerId,
    pendingNavigation,
    clearPendingNavigation,
    completeTour,
    speakArbitrary,
  } = useLedger();

  const navigate = useNavigate();
  const location = useLocation();
  const [tourStep, setTourStep] = useState(0);
  const [briefPlayed, setBriefPlayed] = useState(false);

  // Bridge voice navigation commands to React Router
  useEffect(() => {
    if (pendingNavigation) {
      navigate(pendingNavigation);
      clearPendingNavigation();
    }
  }, [pendingNavigation, navigate, clearPendingNavigation]);

  // Optional Daily Brief on open
  useEffect(() => {
    if (!briefPlayed && store.user?.onboarded && store.settings.dailyBriefOnOpen) {
      setBriefPlayed(true);
      const tpl = SPOKEN_TEMPLATES[voiceLocale];
      const brief = fillTemplate(tpl.daily_brief, {
        overdueCount: metrics.overdueCustomersCount,
        outstanding: formatSpokenRupees(metrics.totalOutstandingPaise),
        yesterday: formatSpokenRupees(metrics.yesterdayCollectionsPaise),
      });
      speakArbitrary(brief);
    }
  }, [briefPlayed, store.user?.onboarded, store.settings.dailyBriefOnOpen, voiceLocale, metrics, speakArbitrary]);

  // Route guards
  if (!store.user) {
    return <Navigate to="/login" replace />;
  }
  if (!store.user.onboarded) {
    return <Navigate to="/onboarding" replace />;
  }

  const navItems = [
    { to: '/app/home', label: t('tabHome'), icon: Home },
    { to: '/app/customers', label: t('tabCustomers'), icon: Users },
    {
      to: '/app/activity',
      label: t('tabActivity'),
      icon: Clock,
    },
    {
      to: '/app/remind',
      label: t('tabRemind'),
      icon: BellRing,
      badge: metrics.overdueCustomersCount > 0 ? metrics.overdueCustomersCount : undefined,
    },
    {
      to: '/app/more',
      label: t('tabMore'),
      icon: MoreHorizontal,
      matchExtra: ['/app/insights', '/app/settings'],
    },
  ];

  const todayFormatted = new Date().toLocaleDateString(
    uiLanguage === 'kn' ? 'kn-IN' : uiLanguage === 'hi' ? 'hi-IN' : 'en-IN',
    { day: 'numeric', month: 'short', weekday: 'short' },
  );

  const activeReminderCustomer = activeReminderCustomerId
    ? store.customers.find((c) => c.id === activeReminderCustomerId) ?? null
    : null;

  const showTour = !store.tourCompleted && location.pathname === '/app/home';
  const tourSteps = [
    {
      title: '1. Tap the Mic & Speak',
      body: 'Speak a credit sale or payment in Hindi, Kannada, or Hinglish — for example: "Ramesh ko 180 rupaye udhaar".',
    },
    {
      title: '2. Confirm by Saying "Haan"',
      body: 'Bol Khata reads back what it understood. Nothing enters your ledger until you say "haan" or tap Yes.',
    },
    {
      title: '3. Customers, Activity & WhatsApp Reminders',
      body: 'Use the tabs to check customer balances, audit full append-only history, and send overdue reminders from your WhatsApp.',
    },
  ];

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col lg:flex-row">
      <ToastViewport />

      {/* Desktop Left Sidebar (>=1024px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-mist p-5 z-30">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-10 h-10 rounded-[12px] bg-gold flex items-center justify-center text-ink font-bold shadow-xs">
            <BookOpenText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold font-money text-ink leading-none">
              {t('appName')}
            </div>
            <div className="text-xs text-text-muted mt-0.5 flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${isOnline ? 'bg-green' : 'bg-gold'}`}
              />
              <span>{isOnline ? t('online') : t('offline')}</span>
            </div>
          </div>
        </div>

        <nav className="space-y-1.5 flex-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const extraActive = item.matchExtra?.some((p) =>
              location.pathname.startsWith(p),
            );
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `min-h-[48px] px-4 py-2.5 rounded-[14px] flex items-center justify-between font-semibold text-base transition-colors ${
                    isActive || extraActive
                      ? 'bg-ink text-white shadow-xs'
                      : 'text-ink hover:bg-paper-dark/70'
                  }`
                }
              >
                <span className="inline-flex items-center gap-3">
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-chili text-white">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-3 pt-4 border-t border-mist">
          <LanguageSwitcher value={uiLanguage} onChange={setLanguage} compact />

          <button
            type="button"
            onClick={() => setHelpSheetOpen(true)}
            className="w-full min-h-[44px] px-3 rounded-[12px] bg-paper hover:bg-paper-dark text-sm font-semibold text-ink flex items-center gap-2 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-gold" />
            <span className="truncate">{t('helpWhatCanISay')}</span>
          </button>

          <div className="p-3 rounded-[14px] bg-paper border border-mist">
            <div className="font-bold text-sm text-ink truncate">
              {store.settings.shopName}
            </div>
            <div className="text-xs text-text-muted truncate">
              +91 {store.user.phone}
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/');
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-chili hover:underline cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('logout')}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Top Header (<1024px) */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-mist px-4 py-2.5">
        <div className="max-w-[640px] mx-auto flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-bold font-money text-base text-ink truncate">
              {store.settings.shopName}
            </div>
            <div className="text-xs text-text-muted flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${isOnline ? 'bg-green' : 'bg-gold'}`}
              />
              <span className="truncate">
                {isOnline ? todayFormatted : t('offline')}
              </span>
            </div>
          </div>
          <LanguageSwitcher value={uiLanguage} onChange={setLanguage} compact />
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-[248px] lg:pr-[384px] pb-32 lg:pb-10">
        <div className="w-full max-w-[640px] lg:max-w-4xl mx-auto px-4 sm:px-6 pt-4 lg:pt-7">
          <Outlet />
        </div>
      </main>

      {/* Desktop Persistent Right Voice Assistant Panel (>=1024px) */}
      <aside
        aria-label={t('voiceAssistant')}
        className="hidden lg:block lg:w-[384px] lg:fixed lg:inset-y-0 lg:right-0 bg-paper-dark/55 border-l border-mist p-5 overflow-y-auto z-30"
      >
        <VoiceAssistantSurface />
      </aside>

      {/* Mobile & Tablet Floating MicButton + Bottom Navigation (<1024px) */}
      <div className="lg:hidden fixed bottom-[74px] left-1/2 -translate-x-1/2 z-40">
        <MicButton
          state={micState}
          size="lg"
          label={t('tapToSpeak')}
          onClick={() => toggleMic()}
        />
      </div>

      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-mist px-2 pb-1 pt-1.5"
      >
        <div className="max-w-[640px] mx-auto grid grid-cols-5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const extraActive = item.matchExtra?.some((p) =>
              location.pathname.startsWith(p),
            );
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `min-h-[54px] rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-xs font-semibold relative transition-colors ${
                    isActive || extraActive ? 'text-ink bg-gold-soft/70 font-bold' : 'text-text-muted'
                  }`
                }
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[64px]">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="absolute top-1 right-3 w-4 h-4 rounded-full bg-chili text-white text-[10px] font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Mobile Voice Bottom Sheet */}
      <div className="lg:hidden">
        <ResponsiveSheet
          open={voiceSheetOpen}
          onClose={() => setVoiceSheetOpen(false)}
          title={t('voiceAssistant')}
        >
          <VoiceAssistantSurface compactHeader />
        </ResponsiveSheet>
      </div>

      {/* Global Help & Reminder Sheets */}
      <HelpSheet />
      <ReminderDraftSheet
        customer={activeReminderCustomer}
        open={Boolean(activeReminderCustomer)}
        onClose={() => setActiveReminderCustomerId(null)}
      />

      {/* 3-Step First-Run Coach-Mark Tour */}
      {showTour && (
        <div className="fixed inset-0 z-50 bg-ink/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[24px] bg-white p-6 border-2 border-gold shadow-[var(--shadow-elevated)] space-y-4 animate-sheet-up">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gold bg-ink px-3 py-1 rounded-full">
                Quick Tour ({tourStep + 1}/3)
              </span>
              <button
                type="button"
                onClick={completeTour}
                className="text-xs font-semibold text-text-muted hover:text-ink underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <h3 className="text-2xl font-bold text-ink">{tourSteps[tourStep].title}</h3>
            <p className="text-base text-text-muted">{tourSteps[tourStep].body}</p>
            <div className="flex items-center justify-between pt-2">
              <div className="flex gap-1.5">
                {[0, 1, 2].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2 rounded-full transition-all ${
                      idx === tourStep ? 'w-6 bg-gold' : 'w-2 bg-mist'
                    }`}
                  />
                ))}
              </div>
              <div className="flex gap-2">
                {tourStep > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setTourStep((s) => s - 1)}
                  >
                    {t('back')}
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (tourStep < 2) setTourStep((s) => s + 1);
                    else completeTour();
                  }}
                >
                  {tourStep < 2 ? t('next') : 'Got it'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
