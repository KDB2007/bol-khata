import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpenText, CheckCircle2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { OtpInput, PhoneInput } from '@/components/ui/Inputs';
import { Button, Card, LanguageSwitcher } from '@/components/ui/Primitives';
import { useLedger } from '@/state/LedgerContext';

export function LoginPage() {
  const {
    t,
    uiLanguage,
    voiceLocale,
    setLanguage,
    loginWithPhone,
    startDemoShop,
  } = useLedger();
  const navigate = useNavigate();

  const [step, setStep] = useState<'phone' | 'otp' | 'verified'>('phone');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | undefined>();
  const [resendTimer, setResendTimer] = useState(30);

  useEffect(() => {
    if (step !== 'otp' || resendTimer <= 0) return;
    const id = window.setInterval(() => {
      setResendTimer((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [step, resendTimer]);

  const handleSendOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setPhoneError('Enter a valid 10-digit mobile number');
      return;
    }
    setPhoneError(undefined);
    setOtp('');
    setOtpError(undefined);
    setResendTimer(30);
    setStep('otp');
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length !== 6) {
      setOtpError('Enter all 6 digits');
      return;
    }
    setOtpError(undefined);
    setStep('verified');
    const { alreadyOnboarded } = loginWithPhone(phone);
    window.setTimeout(() => {
      navigate(alreadyOnboarded ? '/app/home' : '/onboarding');
    }, 650);
  };

  const maskedPhone =
    phone.length === 10
      ? `+91 ${phone.slice(0, 2)}XXX XXX${phone.slice(8)}`
      : `+91 ${phone}`;

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      <header className="max-w-xl w-full mx-auto px-4 py-5 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 font-bold font-money text-xl text-ink"
        >
          <span className="w-9 h-9 rounded-[10px] bg-gold flex items-center justify-center">
            <BookOpenText className="w-5 h-5" />
          </span>
          <span>{t('appName')}</span>
        </Link>
        <LanguageSwitcher value={uiLanguage} onChange={setLanguage} compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pb-12">
        <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
          {step === 'phone' && (
            <form onSubmit={handleSendOtp} className="space-y-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                  Log in to your shop
                </h1>
                <p className="text-sm text-text-muted mt-1">
                  Enter or speak your 10-digit mobile number.
                </p>
              </div>

              <PhoneInput
                value={phone}
                onChange={(val) => {
                  setPhone(val);
                  if (phoneError) setPhoneError(undefined);
                }}
                locale={voiceLocale}
                error={phoneError}
              />

              <Button
                type="submit"
                variant="primary"
                fullWidth
                disabled={phone.length !== 10}
              >
                Send OTP
              </Button>

              <div className="relative flex items-center justify-center py-1">
                <div className="border-t border-mist w-full" />
                <span className="bg-white px-3 text-xs font-semibold text-text-muted uppercase">
                  or
                </span>
                <div className="border-t border-mist w-full" />
              </div>

              <Button
                type="button"
                variant="secondary"
                fullWidth
                onClick={() => {
                  startDemoShop();
                  navigate('/app/home');
                }}
              >
                Continue as demo shop
              </Button>

              <p className="text-xs text-text-muted text-center">
                By continuing you agree to the{' '}
                <Link to="/terms" className="underline hover:text-ink">
                  Terms
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="underline hover:text-ink">
                  Privacy Policy
                </Link>
                .
              </p>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <button
                type="button"
                onClick={() => setStep('phone')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-muted hover:text-ink cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Change number
              </button>

              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                  Enter the 6-digit code
                </h1>
                <p className="text-sm text-text-muted mt-1">
                  Sent to <strong className="text-ink">{maskedPhone}</strong>
                </p>
              </div>

              <div className="px-3 py-2 rounded-[10px] bg-gold-soft border border-gold/50 text-xs font-semibold text-ink">
                Prototype: use any 6 digits (e.g. 123456)
              </div>

              <OtpInput
                value={otp}
                onChange={(val) => {
                  setOtp(val);
                  if (otpError) setOtpError(undefined);
                }}
                error={otpError}
              />

              <Button type="submit" variant="primary" fullWidth>
                Verify & Continue
              </Button>

              <div className="text-center text-sm text-text-muted">
                {resendTimer > 0 ? (
                  <span>Resend code in {resendTimer}s</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setResendTimer(30)}
                    className="font-bold text-ink underline cursor-pointer"
                  >
                    Resend code
                  </button>
                )}
              </div>
            </form>
          )}

          {step === 'verified' && (
            <div className="py-10 flex flex-col items-center text-center gap-3">
              <div className="w-16 h-16 rounded-full bg-green-soft text-green flex items-center justify-center animate-bounce">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="text-2xl font-bold text-ink">Verified!</h2>
              <p className="text-sm text-text-muted">Opening your ledger...</p>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
