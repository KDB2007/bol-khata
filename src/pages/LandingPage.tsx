import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  Check,
  CheckCircle2,
  MessageSquare,
  Mic,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Button, Card, LanguageSwitcher } from '@/components/ui/Primitives';
import { useLedger } from '@/state/LedgerContext';

export function LandingPage() {
  const { t, uiLanguage, setLanguage, startDemoShop, store } = useLedger();
  const navigate = useNavigate();
  const [demoFrame, setDemoFrame] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setDemoFrame((prev) => (prev + 1) % 4);
    }, 2200);
    return () => window.clearInterval(id);
  }, []);

  const handleTryDemo = () => {
    startDemoShop();
    navigate('/app/home');
  };

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-paper/95 backdrop-blur-xs border-b border-mist">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[12px] bg-gold flex items-center justify-center text-ink shadow-xs">
              <BookOpenText className="w-5 h-5" />
            </div>
            <span className="text-2xl font-bold font-money tracking-tight text-ink">
              {t('appName')}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <LanguageSwitcher value={uiLanguage} onChange={setLanguage} compact />
            <Button
              variant="secondary"
              size="md"
              onClick={() =>
                navigate(store.user?.onboarded ? '/app/home' : '/login')
              }
            >
              {store.user?.onboarded ? t('tabHome') : t('login')}
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold-soft border border-gold/50 text-xs font-bold text-ink">
              <Mic className="w-3.5 h-3.5 text-ink" />
              <span>Hindi • ಕನ್ನಡ • Hinglish</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.35rem] font-bold font-money leading-[1.12] text-ink">
              {t('heroHeadline')}
            </h1>

            <p className="text-lg sm:text-xl text-text-muted max-w-xl leading-relaxed">
              {t('tagline')}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate('/login')}
              >
                <span>{t('getStarted')}</span>
                <ArrowRight className="w-5 h-5" />
              </Button>
              <Button variant="secondary" size="lg" onClick={handleTryDemo}>
                {t('tryDemoShop')}
              </Button>
            </div>

            <div className="flex items-center gap-2 text-sm text-text-muted pt-1">
              <ShieldCheck className="w-4 h-4 text-green shrink-0" />
              <span>{t('nothingSavedCue')}</span>
            </div>
          </div>

          {/* Drawn Animated Phone Mockup */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-[340px] rounded-[36px] bg-ink p-3.5 shadow-[0_20px_50px_rgba(27,31,59,0.22)] border-4 border-ink-2">
              <div className="rounded-[26px] bg-paper p-4 space-y-3.5 border border-mist">
                {/* Mock phone top bar */}
                <div className="flex items-center justify-between text-xs font-semibold text-text-muted border-b border-mist pb-2.5">
                  <span className="font-bold text-ink font-money">Sri Lakshmi Stores</span>
                  <span className="px-2 py-0.5 rounded-full bg-green-soft text-green font-bold">
                    हिं / ಕನ್ನಡ
                  </span>
                </div>

                {/* Step 1: Soundwave + Spoken Utterance */}
                <div
                  className={`rounded-[16px] p-3 border transition-all duration-300 ${
                    demoFrame === 0
                      ? 'bg-gold-soft border-gold scale-[1.01]'
                      : 'bg-white border-mist'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                      1. Shopkeeper speaks
                    </span>
                    <div className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                      {[55, 95, 70, 100, 60].map((h, i) => (
                        <span
                          key={i}
                          style={{ height: demoFrame === 0 ? `${h}%` : '35%' }}
                          className="w-1 bg-gold rounded-full transition-all duration-300"
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm font-bold text-ink">
                    “Ramesh ko 180 ka udhaar”
                  </p>
                </div>

                {/* Step 2: Understanding & Readback */}
                <div
                  className={`rounded-[16px] p-3 border transition-all duration-300 ${
                    demoFrame === 1 || demoFrame === 2
                      ? 'bg-white border-gold shadow-sm'
                      : 'bg-white/75 border-mist'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-text-muted font-bold uppercase mb-1">
                    <span>2. Understood</span>
                    <Volume2 className="w-3.5 h-3.5 text-ink" />
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold text-sm text-ink">
                      Ramesh • Credit Sale
                    </span>
                    <span className="text-xl font-bold font-money text-ink">₹180</span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <div
                      className={`flex-1 py-1.5 rounded-full text-xs font-bold flex items-center justify-center gap-1 transition-all ${
                        demoFrame === 2
                          ? 'bg-green text-white scale-105'
                          : 'bg-gold text-ink'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Haan (Yes)</span>
                    </div>
                    <div className="px-3 py-1.5 rounded-full text-xs font-semibold bg-paper border border-mist text-text-muted">
                      No
                    </div>
                  </div>
                </div>

                {/* Step 3: Ledger Balance Update */}
                <div
                  className={`rounded-[16px] p-3 border transition-all duration-300 ${
                    demoFrame === 3
                      ? 'bg-green-soft border-green'
                      : 'bg-white border-mist'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-text-muted">
                        Ramesh's Khata
                      </div>
                      <div className="text-xs text-green font-semibold flex items-center gap-1 mt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {demoFrame === 3 ? 'Updated just now' : 'Previous due ₹400'}
                      </div>
                    </div>
                    <div
                      className={`text-2xl font-bold font-money px-2 py-0.5 rounded-md transition-colors ${
                        demoFrame === 3 ? 'bg-gold/30 text-ink' : 'text-ink'
                      }`}
                    >
                      {demoFrame === 3 ? '₹580' : '₹400'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Benefit Cards */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
          <div className="grid md:grid-cols-3 gap-5">
            <Card className="p-6 space-y-2.5">
              <div className="w-11 h-11 rounded-[14px] bg-gold-soft text-ink flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-ink">{t('benefit1Title')}</h2>
              <p className="text-base text-text-muted">{t('benefit1Body')}</p>
            </Card>

            <Card className="p-6 space-y-2.5">
              <div className="w-11 h-11 rounded-[14px] bg-green-soft text-green flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-ink">{t('benefit2Title')}</h2>
              <p className="text-base text-text-muted">{t('benefit2Body')}</p>
            </Card>

            <Card className="p-6 space-y-2.5">
              <div className="w-11 h-11 rounded-[14px] bg-chili-soft text-chili flex items-center justify-center">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-ink">{t('benefit3Title')}</h2>
              <p className="text-base text-text-muted">{t('benefit3Body')}</p>
            </Card>
          </div>
        </section>

        {/* How It Works (4 Steps) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-6">
            {t('howItWorks')}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { num: '1', icon: Mic, title: t('stepSpeak'), desc: t('stepSpeakDesc') },
              { num: '2', icon: Volume2, title: t('stepHear'), desc: t('stepHearDesc') },
              { num: '3', icon: Check, title: t('stepHaan'), desc: t('stepHaanDesc') },
              {
                num: '4',
                icon: BookOpenText,
                title: t('stepSaved'),
                desc: t('stepSavedDesc'),
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="rounded-[20px] bg-white border border-mist p-5 space-y-2 shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-full bg-gold text-ink font-bold font-money flex items-center justify-center text-sm">
                      {step.num}
                    </span>
                    <Icon className="w-5 h-5 text-text-muted" />
                  </div>
                  <h3 className="text-lg font-bold text-ink pt-1">{step.title}</h3>
                  <p className="text-sm text-text-muted">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Trust Strip */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
          <div className="rounded-[24px] bg-ink text-white px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <ShieldCheck className="w-8 h-8 text-gold shrink-0" />
              <p className="text-lg sm:text-xl font-semibold font-money">
                {t('trustStrip')}
              </p>
            </div>
            <Button variant="primary" size="md" onClick={handleTryDemo}>
              {t('tryDemoShop')}
            </Button>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-mist bg-white/60 mt-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-text-muted">
          <p>{t('footerPrivacy')}</p>
          <div className="flex items-center gap-5 font-medium">
            <Link to="/privacy" className="hover:text-ink underline">
              {t('privacyLink')}
            </Link>
            <Link to="/terms" className="hover:text-ink underline">
              {t('termsLink')}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
