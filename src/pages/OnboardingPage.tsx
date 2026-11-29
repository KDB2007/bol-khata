import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  Database,
  FilePlus2,
  Mic,
} from 'lucide-react';
import { Navigate, useNavigate } from 'react-router';
import { TRY_SAYING_HOME } from '@/i18n/translations';
import { AudioLevelMeter } from '@/components/ui/MicButton';
import { Button, Card, FilterChip } from '@/components/ui/Primitives';
import { useLedger } from '@/state/LedgerContext';
import type { ShopType, UILanguage } from '@/types/ledger';
import {
  canCaptureSpeech,
  startSpeechCapture,
  type ActiveCaptureSession,
} from '@/voice/speechCapture';

const SHOP_TYPES: { id: ShopType; label: string }[] = [
  { id: 'kirana', label: 'Kirana' },
  { id: 'vegetables', label: 'Vegetables' },
  { id: 'tea_stall', label: 'Tea stall' },
  { id: 'tailor', label: 'Tailor' },
  { id: 'other', label: 'Other' },
];

export function OnboardingPage() {
  const { store, uiLanguage, setLanguage, completeOnboarding, t } = useLedger();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [selectedLang, setSelectedLang] = useState<UILanguage>(uiLanguage || 'hi');
  const [shopName, setShopName] = useState('Sri Lakshmi Stores');
  const [shopNameError, setShopNameError] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [shopType, setShopType] = useState<ShopType>('kirana');
  const [upiId, setUpiId] = useState('');

  // Step 3 Mic check state
  const [micListening, setMicListening] = useState(false);
  const [micTranscript, setMicTranscript] = useState('');
  const [micStatus, setMicStatus] = useState<'idle' | 'ok' | 'failed' | 'unsupported'>(
    () => (canCaptureSpeech() ? 'idle' : 'unsupported'),
  );
  const micSessionRef = useRef<ActiveCaptureSession | null>(null);

  // Step 4 Seed choice
  const [useSampleData, setUseSampleData] = useState(true);

  if (!store.user) {
    return <Navigate to="/login" replace />;
  }

  const handleLanguagePick = (lang: UILanguage) => {
    setSelectedLang(lang);
    setLanguage(lang);
  };

  const handleMicTest = () => {
    if (micListening) {
      micSessionRef.current?.stop();
      return;
    }
    if (!canCaptureSpeech()) {
      setMicStatus('unsupported');
      return;
    }
    setMicListening(true);
    setMicTranscript('');
    micSessionRef.current = startSpeechCapture(
      selectedLang === 'kn' ? 'kn' : 'hi',
      {
        onInterim: (txt) => setMicTranscript(txt),
        onFinal: (txt) => {
          setMicListening(false);
          setMicTranscript(txt);
          setMicStatus('ok');
        },
        onError: (code) => {
          setMicListening(false);
          if (code === 'not-supported' || code === 'not-allowed') {
            setMicStatus('unsupported');
          } else {
            setMicStatus('failed');
          }
        },
      },
    );
  };

  const handleShopVoiceInput = () => {
    if (!canCaptureSpeech()) return;
    micSessionRef.current = startSpeechCapture(selectedLang === 'kn' ? 'kn' : 'hi', {
      onFinal: (txt) => setShopName(txt),
      onError: () => {},
    });
  };

  const handleFinish = () => {
    completeOnboarding({
      language: selectedLang,
      shopName: shopName.trim() || 'Sri Lakshmi Stores',
      ownerName,
      shopType,
      upiId,
      useSampleData,
    });
    navigate('/app/home');
  };

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      <header className="max-w-xl w-full mx-auto px-4 py-5 flex items-center justify-between">
        <div className="inline-flex items-center gap-2 font-bold font-money text-xl">
          <span className="w-9 h-9 rounded-[10px] bg-gold flex items-center justify-center">
            <BookOpenText className="w-5 h-5" />
          </span>
          <span>{t('appName')}</span>
        </div>
        {/* Progress Dots */}
        <div className="flex items-center gap-2" aria-label={`Step ${step} of 4`}>
          {[1, 2, 3, 4].map((num) => (
            <span
              key={num}
              className={`h-2.5 rounded-full transition-all ${
                num === step
                  ? 'w-7 bg-gold'
                  : num < step
                    ? 'w-2.5 bg-green'
                    : 'w-2.5 bg-mist'
              }`}
            />
          ))}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pb-12">
        <Card className="w-full max-w-xl p-6 sm:p-8 space-y-6">
          {/* STEP 1: LANGUAGE */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                  अपनी भाषा चुनें / ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ
                </h1>
                <p className="text-sm text-text-muted mt-1">
                  Choose your ledger and voice language (can be changed anytime).
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => handleLanguagePick('hi')}
                  className={`text-left p-5 rounded-[20px] border-2 transition-all cursor-pointer space-y-2 ${
                    selectedLang === 'hi' || selectedLang === 'en'
                      ? 'border-gold bg-gold-soft/40 shadow-sm'
                      : 'border-mist bg-white hover:border-ink/30'
                  }`}
                >
                  <div className="text-xl font-bold text-ink">हिन्दी / Hinglish</div>
                  <div className="text-xs text-text-muted">Hindi & English mixed</div>
                  <p className="text-sm font-medium text-ink bg-white/80 p-2.5 rounded-[10px] border border-mist">
                    “Ramesh ko do kilo atta, 180 rupaye udhaar”
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleLanguagePick('kn')}
                  className={`text-left p-5 rounded-[20px] border-2 transition-all cursor-pointer space-y-2 ${
                    selectedLang === 'kn'
                      ? 'border-gold bg-gold-soft/40 shadow-sm'
                      : 'border-mist bg-white hover:border-ink/30'
                  }`}
                >
                  <div className="text-xl font-bold text-ink">ಕನ್ನಡ</div>
                  <div className="text-xs text-text-muted">Kannada</div>
                  <p className="text-sm font-medium text-ink bg-white/80 p-2.5 rounded-[10px] border border-mist">
                    “ರಮೇಶ್ ಗೆ ಎರಡು ಕಿಲೋ ಅಕ್ಕಿ, 180 ರೂಪಾಯಿ ಉದ್ರಿ”
                  </p>
                </button>
              </div>

              {(selectedLang === 'hi' || selectedLang === 'en') && (
                <div className="flex items-center justify-between p-3.5 rounded-[14px] bg-paper border border-mist text-sm">
                  <span className="font-medium text-ink">Screen labels display:</span>
                  <div className="inline-flex rounded-full bg-white p-1 border border-mist">
                    <button
                      type="button"
                      onClick={() => handleLanguagePick('hi')}
                      className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                        selectedLang === 'hi' ? 'bg-ink text-white' : 'text-ink'
                      }`}
                    >
                      हिन्दी
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLanguagePick('en')}
                      className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                        selectedLang === 'en' ? 'bg-ink text-white' : 'text-ink'
                      }`}
                    >
                      English / Hinglish
                    </button>
                  </div>
                </div>
              )}

              <Button variant="primary" fullWidth onClick={() => setStep(2)}>
                <span>{t('next')} (Next)</span>
                <ArrowRight className="w-5 h-5" />
              </Button>
            </div>
          )}

          {/* STEP 2: YOUR SHOP */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-ink">Your shop</h1>
                <p className="text-sm text-text-muted mt-1">
                  Used on your dashboard and WhatsApp payment reminders.
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Shop name *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => {
                      setShopName(e.target.value);
                      setShopNameError(false);
                    }}
                    placeholder="Sri Lakshmi Stores"
                    className={`flex-1 min-h-[52px] px-4 rounded-[12px] bg-white border-2 outline-none ${
                      shopNameError ? 'border-chili' : 'border-mist focus:border-ink'
                    }`}
                  />
                  {canCaptureSpeech() && (
                    <button
                      type="button"
                      onClick={handleShopVoiceInput}
                      aria-label="Speak shop name"
                      className="w-12 h-12 rounded-[12px] bg-paper-dark text-ink flex items-center justify-center hover:bg-gold-soft cursor-pointer"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  )}
                </div>
                {shopNameError && (
                  <p className="text-xs text-chili font-semibold mt-1">
                    Please enter your shop name.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Owner name (optional)
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Rajesh"
                  className="w-full min-h-[52px] px-4 rounded-[12px] bg-white border-2 border-mist focus:border-ink outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  Shop type
                </label>
                <div className="flex flex-wrap gap-2">
                  {SHOP_TYPES.map((st) => (
                    <FilterChip
                      key={st.id}
                      active={shopType === st.id}
                      onClick={() => setShopType(st.id)}
                    >
                      {st.label}
                    </FilterChip>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  UPI ID (optional)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourshop@upi"
                  className="w-full min-h-[52px] px-4 rounded-[12px] bg-white border-2 border-mist focus:border-ink outline-none"
                />
                <p className="text-xs text-text-muted mt-1">
                  Used to add a payment link in reminders.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button variant="secondary" onClick={() => setStep(1)}>
                  <ArrowLeft className="w-4 h-4" />
                  {t('back')}
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    if (!shopName.trim()) {
                      setShopNameError(true);
                      return;
                    }
                    setStep(3);
                  }}
                >
                  <span>{t('next')} (Next)</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: MICROPHONE CHECK */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                  Microphone check
                </h1>
                <p className="text-sm text-text-muted mt-1">
                  Bol Khata listens only when you tap the mic. Audio is not stored.
                </p>
              </div>

              <div className="rounded-[20px] bg-paper border border-mist p-5 text-center space-y-4">
                {micStatus === 'unsupported' ? (
                  <div className="space-y-2">
                    <AlertCircle className="w-9 h-9 text-gold mx-auto" />
                    <p className="font-semibold text-ink">
                      Voice is not available in this browser.
                    </p>
                    <p className="text-sm text-text-muted">
                      You can still use typed commands and example phrases on every screen.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="text-base font-bold text-ink">
                      Tap below and say: “{selectedLang === 'kn' ? 'ನಮಸ್ಕಾರ' : 'Namaste'}”
                    </p>
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={handleMicTest}
                    >
                      <Mic className="w-5 h-5" />
                      {micListening ? t('listening') : 'Allow microphone & test'}
                    </Button>
                    {micListening && <AudioLevelMeter active={true} />}
                    {micTranscript && (
                      <p className="text-sm italic text-ink">Heard: “{micTranscript}”</p>
                    )}
                    {micStatus === 'ok' && (
                      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-green-soft text-green font-bold text-sm">
                        <CheckCircle2 className="w-4 h-4" />
                        Microphone works!
                      </div>
                    )}
                    {micStatus === 'failed' && (
                      <div className="space-y-2">
                        <p className="text-sm font-bold text-chili">
                          We could not hear you.
                        </p>
                        <Button variant="secondary" size="sm" onClick={handleMicTest}>
                          Retry
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button variant="secondary" onClick={() => setStep(2)}>
                  <ArrowLeft className="w-4 h-4" />
                  {t('back')}
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" onClick={() => setStep(4)}>
                    {t('skip')}
                  </Button>
                  <Button variant="primary" onClick={() => setStep(4)}>
                    {t('next')}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: STARTING DATA */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                  How would you like to start?
                </h1>
                <p className="text-sm text-text-muted mt-1">
                  Choose sample data to explore overdue reminders and voice queries right away.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setUseSampleData(true)}
                  className={`text-left p-5 rounded-[20px] border-2 transition-all cursor-pointer space-y-2 ${
                    useSampleData
                      ? 'border-gold bg-gold-soft/40 shadow-sm'
                      : 'border-mist bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Database className="w-5 h-5 text-ink" />
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gold text-ink">
                      Recommended
                    </span>
                  </div>
                  <div className="text-lg font-bold text-ink">Start with sample data</div>
                  <p className="text-xs text-text-muted">
                    5 sample customers (Ramesh, Rakesh, Suresh, Mohan, Lakshmi) & recent transactions.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setUseSampleData(false)}
                  className={`text-left p-5 rounded-[20px] border-2 transition-all cursor-pointer space-y-2 ${
                    !useSampleData
                      ? 'border-gold bg-gold-soft/40 shadow-sm'
                      : 'border-mist bg-white'
                  }`}
                >
                  <FilePlus2 className="w-5 h-5 text-ink" />
                  <div className="text-lg font-bold text-ink">Start empty</div>
                  <p className="text-xs text-text-muted">
                    Begin with a clean ₹0 ledger for your shop.
                  </p>
                </button>
              </div>

              <div className="rounded-[16px] bg-paper border border-mist p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
                  What you can say
                </div>
                <ul className="space-y-1.5 text-sm font-medium text-ink">
                  {TRY_SAYING_HOME[selectedLang].map((ex, i) => (
                    <li key={i}>• “{ex.utterance}”</li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button variant="secondary" onClick={() => setStep(3)}>
                  <ArrowLeft className="w-4 h-4" />
                  {t('back')}
                </Button>
                <Button variant="primary" size="lg" onClick={handleFinish}>
                  Open my ledger
                </Button>
              </div>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
