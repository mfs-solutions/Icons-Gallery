import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, LoaderCircle } from 'lucide-react';

type AuthView = 'login' | 'signup' | 'forgot-password' | 'verify-email' | 'new-password';
type Flow = 'signup' | 'reset' | null;

interface AuthFlowProps {
  view: AuthView;
  navigate: (view: AuthView | 'generator') => void;
  onAuthenticated: (accountId: string) => void;
}

const fieldClass = 'w-full h-11 px-3 rounded-md border border-zinc-300 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-700';
const labelClass = 'block text-sm font-semibold text-zinc-800 mb-2';

export default function AuthFlow({ view, navigate, onAuthenticated }: AuthFlowProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [flow, setFlow] = useState<Flow>(null);
  const [resetVerified, setResetVerified] = useState(false);
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [deadline, setDeadline] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (view !== 'verify-email' || !deadline) return;
    const update = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [view, deadline]);

  const go = (next: AuthView | 'generator') => {
    if (busy) return;
    setError('');
    setMessage('');
    setShowPassword(false);
    setPassword('');
    navigate(next);
  };

  const callAuth = async (action: string, payload: object): Promise<{ accountId?: string; message?: string }> => {
    const response = await fetch(`/api/auth/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to continue. Please try again.');
    return result;
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (view === 'verify-email') {
        if (!flow) throw new Error('Start again to request a code.');
        const result = await callAuth('verify', { email, flow, code: code.join('') });
        setCode(['', '', '', '', '', '']);
        if (flow === 'signup') {
          if (!result.accountId) throw new Error('Unable to sign in. Please try again.');
          onAuthenticated(result.accountId);
        } else { setResetVerified(true); navigate('new-password'); }
      } else if (view === 'new-password') {
        if (flow !== 'reset' || !resetVerified) throw new Error('Start again to reset your password.');
        const result = await callAuth('new-password', { password });
        setPassword('');
        setFlow(null);
        setResetVerified(false);
        navigate('login');
        setMessage(result.message || 'Password updated. Please sign in.');
      } else if (view === 'login') {
        const result = await callAuth('login', { email, password });
        if (!result.accountId) throw new Error('Unable to sign in. Please try again.');
        setPassword('');
        onAuthenticated(result.accountId);
      } else {
        const nextFlow = view === 'signup' ? 'signup' : 'reset';
        await callAuth(nextFlow === 'signup' ? 'signup' : 'recover', nextFlow === 'signup' ? { name, email, password } : { email });
        setFlow(nextFlow);
        setResetVerified(false);
        setPassword('');
        setCode(['', '', '', '', '', '']);
        setDeadline(Date.now() + 60000);
        setRemaining(60);
        navigate('verify-email');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to continue. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!flow || busy || remaining > 0) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await callAuth('resend', { email, flow });
      setDeadline(Date.now() + 60000);
      setRemaining(60);
      setCode(['', '', '', '', '', '']);
      setMessage(result.message || 'A new code has been requested.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to send a code. Please try again.');
    } finally { setBusy(false); }
  };

  const updateCode = (index: number, input: string) => {
    const digits = input.replace(/\D/g, '');
    const next = [...code];
    if (!digits) next[index] = '';
    else for (let offset = 0; offset < digits.length && index + offset < 6; offset++) next[index + offset] = digits[offset];
    setCode(next);
    setError('');
    if (digits) inputs.current[Math.min(index + digits.length, 5)]?.focus();
  };

  const title = view === 'login' ? 'Sign in' : view === 'signup' ? 'Create account' : view === 'forgot-password' ? 'Reset password' : view === 'verify-email' ? 'Verify your email' : 'Create a new password';
  const button = view === 'login' ? 'Sign In' : view === 'signup' ? 'Next' : view === 'forgot-password' ? 'Verify Email' : view === 'verify-email' ? 'Verify' : 'Submit';
  const loading = view === 'verify-email' ? 'Verifying...' : view === 'new-password' ? 'Saving...' : 'Please wait...';

  return (
    <main className="flex-1 bg-zinc-50 px-4 py-10 sm:py-16">
      <div className="mx-auto w-full max-w-sm">
        <button type="button" onClick={() => go('generator')} className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950 mb-7">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to generator
        </button>
        <div className="bg-white border border-zinc-200 rounded-lg p-6 sm:p-8 shadow-sm">
          <div className="w-10 h-10 rounded-md bg-blue-950 text-white flex items-center justify-center font-bold text-sm mb-6">IG</div>
          <h2 className="text-2xl font-bold text-zinc-950">{title}</h2>
          <p className="mt-2 text-sm text-zinc-600">
            {view === 'verify-email' ? (email ? <>Enter the 6-digit code for <strong className="break-all">{email}</strong>.</> : 'Start again to request a code.') : view === 'new-password' ? 'Choose a new password.' : view === 'forgot-password' ? 'Enter your email address to continue.' : view === 'signup' ? 'Join Icons Gallery.' : 'Welcome back to Icons Gallery.'}
          </p>
          <form className="mt-6 space-y-5" noValidate onSubmit={submit}>
            {view === 'signup' && <div><label htmlFor="account-name" className={labelClass}>Name</label><input id="account-name" name="name" autoComplete="name" maxLength={100} value={name} onChange={event => setName(event.target.value)} className={fieldClass} /></div>}
            {(view === 'login' || view === 'signup' || view === 'forgot-password') && <div><label htmlFor="account-email" className={labelClass}>Email</label><input id="account-email" name="email" type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" value={email} onChange={event => setEmail(event.target.value)} className={fieldClass} /></div>}
            {(view === 'login' || view === 'signup' || view === 'new-password') && (
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <label htmlFor="account-password" className="text-sm font-semibold text-zinc-800">{view === 'new-password' ? 'New password' : 'Password'}</label>
                  {view === 'login' && <button type="button" onClick={() => go('forgot-password')} className="text-xs font-semibold text-blue-800 hover:underline">Forgot password?</button>}
                </div>
                <div className="relative">
                  <input id="account-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={view === 'login' ? 'current-password' : 'new-password'} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} className={`${fieldClass} pr-12`} />
                  <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'} className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-zinc-500 hover:text-zinc-900">{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
                </div>
                {view !== 'login' && <p className="mt-2 text-xs text-zinc-500">At least 8 characters.</p>}
              </div>
            )}
            {view === 'verify-email' && (
              <div>
                <label className={labelClass} htmlFor="otp-digit-0">Verification code</label>
                <div className="grid grid-cols-6 gap-2" onPaste={event => { event.preventDefault(); updateCode(0, event.clipboardData.getData('text')); }}>
                  {code.map((digit, index) => <input key={index} id={`otp-digit-${index}`} ref={element => { inputs.current[index] = element; }} aria-label={`Digit ${index + 1} of 6`} inputMode="numeric" autoComplete={index === 0 ? 'one-time-code' : 'off'} value={digit} onChange={event => updateCode(index, event.target.value)} onKeyDown={event => { if (event.key === 'Backspace' && !code[index] && index > 0) inputs.current[index - 1]?.focus(); if (event.key === 'ArrowLeft' && index > 0) inputs.current[index - 1]?.focus(); if (event.key === 'ArrowRight' && index < 5) inputs.current[index + 1]?.focus(); }} className="w-full min-w-0 h-12 border border-zinc-300 rounded-md text-center text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-blue-700" />)}
                </div>
                <div className="mt-4 text-sm text-zinc-600">{remaining > 0 ? `Resend code in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` : <button type="button" disabled={busy || !flow} onClick={resend} className="font-semibold text-blue-800 hover:underline disabled:opacity-50">Resend code</button>}</div>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
            <button type="submit" disabled={busy} className="w-full h-11 rounded-md bg-blue-950 hover:bg-blue-900 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2">{busy && <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />}{busy ? loading : button}</button>
          </form>
          <div className="mt-6 pt-5 border-t border-zinc-100 text-sm text-zinc-600">
            {view === 'login' ? <>New to Icons Gallery? <button type="button" onClick={() => go('signup')} className="font-semibold text-blue-800 hover:underline">Create account</button></> : <>Already have an account? <button type="button" onClick={() => go('login')} className="font-semibold text-blue-800 hover:underline">Sign in</button></>}
          </div>
        </div>
      </div>
    </main>
  );
}