import { useEffect, useRef, useState } from 'react';
import { CircleCheck, CircleMinus, CircleX, Clock3, LoaderCircle, LockKeyhole, TriangleAlert } from 'lucide-react';
import { parsePaymentStatus, type PaymentResult } from './paymentStatus';

type PaymentState = PaymentResult | { status: 'loading' };

interface PaymentConfirmationProps {
  onComplete: () => void;
  onGenerator: () => void;
  onPlans: () => void;
  onSignIn: () => void;
}

const buttonClass = 'inline-flex min-h-11 items-center justify-center rounded-md px-5 py-2.5 text-sm font-semibold transition-colors';

export default function PaymentConfirmation({ onComplete, onGenerator, onPlans, onSignIn }: PaymentConfirmationProps) {
  const [state, setState] = useState<PaymentState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const complete = useRef(onComplete);
  complete.current = onComplete;

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    fetch('/api/auth/payment-status', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then(async response => {
        if (response.status === 401) return { status: 'sign-in' } as const;
        if (!response.ok) return { status: 'unverified' } as const;
        return parsePaymentStatus(await response.json());
      })
      .catch(() => ({ status: 'unverified' } as const))
      .then(result => {
        if (controller.signal.aborted) return;
        setState(result);
        complete.current();
      });
    return () => controller.abort();
  }, [attempt]);

  const content = {
    success: { title: 'Congratulations!', description: 'Your payment has been confirmed.', icon: CircleCheck, color: 'text-emerald-700', background: 'bg-emerald-50' },
    failed: { title: 'Payment failed', description: 'Your payment could not be completed.', icon: CircleX, color: 'text-red-700', background: 'bg-red-50' },
    cancelled: { title: 'Payment cancelled', description: 'This payment was cancelled.', icon: CircleMinus, color: 'text-zinc-600', background: 'bg-zinc-100' },
    pending: { title: 'Payment pending', description: 'Your payment has not been confirmed yet.', icon: Clock3, color: 'text-amber-700', background: 'bg-amber-50' },
    unverified: { title: 'Unable to verify payment', description: 'We could not confirm your payment status. Please check again before trying to pay.', icon: TriangleAlert, color: 'text-amber-700', background: 'bg-amber-50' },
    'sign-in': { title: 'Sign in to check your payment', description: 'Sign in to your account to verify your payment status.', icon: LockKeyhole, color: 'text-blue-800', background: 'bg-blue-50' },
  };

  if (state.status === 'loading') return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-4 py-16">
      <div role="status" className="text-center"><LoaderCircle className="mx-auto h-8 w-8 animate-spin text-blue-900" aria-hidden="true" /><h2 className="mt-5 text-xl font-bold text-zinc-950">Checking your payment</h2><p className="mt-2 text-sm text-zinc-600">Please wait while we verify your payment status.</p></div>
    </main>
  );

  const current = content[state.status];
  const Icon = current.icon;
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-4 py-16">
      <section aria-labelledby="payment-result-title" className="w-full max-w-md text-center">
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${current.background} ${current.color}`}><Icon className="h-7 w-7" aria-hidden="true" /></div>
        <h2 id="payment-result-title" className="mt-5 text-2xl font-bold text-zinc-950">{current.title}</h2>
        <p role="status" className="mt-3 text-sm leading-6 text-zinc-600">{current.description}</p>
        {state.status === 'success' && <dl className="mt-7 border-y border-zinc-200 py-4 text-left text-sm"><div className="flex justify-between gap-4 py-2"><dt className="text-zinc-600">Plan</dt><dd className="font-semibold text-zinc-950">{state.plan === 'gold' ? 'Gold' : 'Platinum'}</dd></div><div className="flex justify-between gap-4 py-2"><dt className="text-zinc-600">Start date</dt><dd className="font-semibold text-zinc-950">{new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${state.startDate}T00:00:00Z`))}</dd></div></dl>}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {(state.status === 'unverified' || state.status === 'pending') && <button type="button" onClick={() => setAttempt(value => value + 1)} className={`${buttonClass} bg-blue-950 text-white hover:bg-blue-900`}>Check again</button>}
          {state.status === 'sign-in' && <button type="button" onClick={onSignIn} className={`${buttonClass} bg-blue-950 text-white hover:bg-blue-900`}>Sign in</button>}
          {(state.status === 'failed' || state.status === 'cancelled') && <button type="button" onClick={onPlans} className={`${buttonClass} bg-blue-950 text-white hover:bg-blue-900`}>View plans</button>}
          <button type="button" onClick={onGenerator} className={`${buttonClass} ${state.status === 'success' ? 'bg-blue-950 text-white hover:bg-blue-900' : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'}`}>{state.status === 'success' ? 'Explore Subscription' : 'Back to generator'}</button>
        </div>
      </section>
    </main>
  );
}