"use client";

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Eye, EyeOff } from '@/components/ui/icons';
import Magnetic from '@/components/fx/Magnetic';
import '@/components/looks/room/tokens.css';
import '@/components/landing/night.css';
import './login.css';
import { LampHead, Stamp } from '@/components/looks/room/art';
import SignupFlow from '@/components/auth/SignupFlow';
import SocialButtons from '@/components/auth/SocialButtons';
import { providerErrorMessage, type SocialProvider } from '@/lib/auth/auth-api';
import ResetPassword from '@/components/auth/ResetPassword';
import TwoFactorStep from '@/components/auth/TwoFactorStep';
import VerifyEmailStep from '@/components/auth/VerifyEmailStep';
import { Button, Card, Input } from '@/components/ui';
import { fetchAuthConfig } from '@/lib/auth/config';
import { TurnstileSlot } from "@/components/auth/TurnstileSlot";
import { ROUTES } from '@/lib/routes';
import { safeNext } from '@/lib/auth/session-cookie';
import Logo from '@/components/brand/Logo';

/** What the card shows: the log-in form, or one of the steps that can follow it. */
type Mode = 'login' | 'register' | 'two-factor' | 'verify' | 'forgot';

export default function LoginPage() {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [mode, setMode] = useState<Mode>('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  const isRegister = mode === 'register';

  const { login, refresh, user, loading: authLoading } = useAuth();
  const router = useRouter();
  // ?next= (an app page that sent you here) and ?mode=register (the landing page's "Start free")
  const [next, setNext] = useState<string>(ROUTES.today);

  useEffect(() => {
    let alive = true;
    fetchAuthConfig().then((c) => { if (alive) setProviders((['google', 'github'] as const).filter((p) => c[p])); });
    const q = new URLSearchParams(window.location.search);
    const ssoError = providerErrorMessage(q.get('sso'), q.get('error'));
    if (ssoError) setError(ssoError);
    if (q.get('mode') === 'register') setMode('register');
    setNext(safeNext(q.get('next'), ROUTES.today));
    return () => { alive = false; };
  }, []);

  // Already signed in (a bookmark, the back button): on to the app.
  useEffect(() => {
    if (!authLoading && user && mode === 'login') router.replace(safeNext(new URLSearchParams(window.location.search).get('next'), ROUTES.today));
  }, [authLoading, user, mode, router]);

  async function signedIn() {
    await refresh();
    router.push(next);
  }

  const handleChange = (e: React.FormEvent<HTMLInputElement>) => {
    const { name, value } = e.currentTarget;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    setNotice('');
    try {
      const result = await login(formData.email, formData.password);
      if (result.status === 'signed-in') router.push(next);
      else if (result.status === 'two-factor') setMode('two-factor');
      else if (result.status === 'verify-email') setMode('verify');
      else setError(result.failure.message);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const toggleMode = () => {
    setMode(isRegister ? 'login' : 'register');
    setError('');
    setNotice('');
    setFormData({ email: '', password: '' });
  };
  const backToLogin = () => { setMode('login'); setError(''); };

  return (
    <main id="main-content" tabIndex={-1} className="login night outline-none">

      {/* Left: what CourseMateAI is, shown rather than told (wide screens only) */}
      <div className="login__room" aria-hidden="true"><i /></div>
      <div className="login__lamp" aria-hidden="true"><LampHead /></div>
      <section className="login__showcase" aria-label="About CourseMateAI">
        <div className="login__brand"><Link href={ROUTES.home} aria-label="CourseMateAI home" className="inline-flex"><Logo size={30} /></Link></div>

        <div className="login__pitch">
          <h2 className="login__headline">Your PDFs, turned into a tutor.</h2>
          <p className="login__lede">
            Upload a PDF and ask it anything. Turn it into quizzes, flashcards and notes, then take what you learned into a boss fight.
          </p>
        </div>

        {/* a question, its answer and a review card, lying on the desk */}
        <div className="login__desk" aria-hidden="true">
          <p className="login__ask sheet sheet--note">What does the mitochondrion do?</p>
          <div className="login__answer sheet sheet--taped">
            <p>It makes most of the cell&apos;s ATP <span className="landing-cite">p. 12</span>, on the folds of its inner membrane.</p>
            <p className="login__source">Cell Biology.pdf, page 12</p>
          </div>
          <span className="login__stamp"><Stamp color="var(--lamp-green)" /></span>
        </div>
      </section>

      {/* Right: the form */}
      <section className="login__panel">
        <div className="login__card sheet">
          <div className="login__card-head">
            <h1 className="login__title"><Logo size={24} /></h1>
          </div>
          <h2 className="login__welcome">{isRegister ? 'Create your account' : 'Welcome back'}</h2>
          <p className="login__sub">{isRegister ? 'A few details and you are in.' : 'Log in to pick up where you left off.'}</p>

          {(mode === 'login' || mode === 'register') && providers.length > 0 && (
            <div className="space-y-4 mb-4">
              <SocialButtons providers={providers} onError={setError} />
              <p className="login__or text-center text-xs text-fg-muted" aria-hidden="true">or with your email</p>
            </div>
          )}

          {mode === 'register' ? (
            <SignupFlow onDone={() => router.push(next)} />
          ) : mode === 'two-factor' ? (
            <TwoFactorStep onDone={signedIn} onCancel={backToLogin} />
          ) : mode === 'verify' ? (
            <VerifyEmailStep email={formData.email} password={formData.password} sent={false} onVerified={async () => {
              // verifying signs nobody in: sign in again with the password typed above (two-step may follow)
              const r = await login(formData.email, formData.password);
              if (r.status === 'two-factor') { setMode('two-factor'); return; }
              if (r.status !== 'signed-in') throw new Error('Your email is verified. Sign in with your password to continue.');
              await signedIn();
            }} />
          ) : mode === 'forgot' ? (
            <ResetPassword initialEmail={formData.email}
              onDone={(email) => { setMode('login'); setFormData({ email, password: '' }); setNotice('Password changed. Log in with the new one.'); }}
              onCancel={backToLogin} />
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <Input label="Email" type="email" name="email" value={formData.email} onChange={handleChange}
                placeholder="you@example.com" required />

              <Input label="Password" type={showPassword ? "text" : "password"} name="password" value={formData.password}
                onChange={handleChange} placeholder="••••••••" required minLength={8}
                trailing={
                  <Button variant="ghost" size="sm" icon onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </Button>
                } />

              <div className="text-right -mt-2">
                <Button variant="ghost" size="sm" onClick={() => { setMode('forgot'); setError(''); }}>Forgot password?</Button>
              </div>

              {notice && <Card tone="success" pad="sm" role="status"><p className="text-sm">{notice}</p></Card>}
              {error && (
                <Card tone="danger" pad="sm" role="alert">
                  <p className="text-sm text-ink-red">{error}</p>
                </Card>
              )}

              <TurnstileSlot />
              <Magnetic className="block w-full" strength={0.12}>
                <Button type="submit" variant="primary" size="lg" block loading={loading}>
                  {loading ? 'Logging in…' : 'Log in'}
                </Button>
              </Magnetic>
            </form>
          )}

          {mode !== 'login' && mode !== 'register' && error && (
            <Card tone="danger" pad="sm" role="alert" className="mt-4"><p className="text-sm text-ink-red">{error}</p></Card>
          )}

          {(mode === 'login' || mode === 'register') && <div className="mt-6 text-center">
            <Button variant="ghost" size="sm" onClick={toggleMode}>
              {isRegister ? 'Already have an account? ' : "Don't have an account? "}
              <span className="font-semibold text-ink-blue">{isRegister ? 'Log in' : 'Sign up'}</span>
            </Button>
          </div>}
        </div>

        {/* the agreement itself is a box you tick (at sign-up, or once inside for Google and GitHub sign-ups) */}
        <p className="text-center text-xs text-fg-muted mt-6">
          <a className="underline" href="/legal/terms">Terms of Service</a>, <a className="underline" href="/legal/privacy">Privacy Policy</a>,{" "}
          <a className="underline" href="/legal/refunds">Refunds</a>
        </p>
      </section>
    </main>
  );
}
