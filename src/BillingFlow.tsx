import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, LockKeyhole } from 'lucide-react';

type Plan = 'gold' | 'platinum';
type Quote = { plan: Plan; currency: 'USD'; amount: number; tax: number; total: number; startDate: string };

interface BillingFlowProps {
  view: 'billing' | 'review';
  plan: string | null;
  navigate: (view: 'billing' | 'review', plan: Plan) => void;
  onPlans: () => void;
  onSignIn: () => void;
}

const fieldClass = 'w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-700';
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const money = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount / 100);

export default function BillingFlow({ view, plan, navigate, onPlans, onSignIn }: BillingFlowProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [address, setAddress] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const pendingRequest = useRef<AbortController | null>(null);
  const validPlan = plan === 'gold' || plan === 'platinum' ? plan : null;
  const activeQuote = quote?.plan === validPlan ? quote : null;

  useEffect(() => {
    setBusy(false);
    return () => { pendingRequest.current?.abort(); pendingRequest.current = null; };
  }, [plan, view]);

  const requestQuote = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !validPlan) return;
    setBusy(true);
    setError('');
    setNeedsSignIn(false);
    const controller = new AbortController();
    pendingRequest.current = controller;
    try {
      const response = await fetch('/api/auth/billing-quote', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: validPlan, firstName, lastName, address }), signal: controller.signal,
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 401) setNeedsSignIn(true);
      if (!response.ok) throw new Error(result.error || 'Unable to prepare your review. Please try again.');
      if (result.plan !== validPlan || result.currency !== 'USD' || !Number.isSafeInteger(result.amount) || !Number.isSafeInteger(result.tax) || !Number.isSafeInteger(result.total) || !/^\d{4}-\d{2}-\d{2}$/.test(result.startDate)) throw new Error('Unable to verify your plan details. Please try again.');
      setQuote(result as Quote);
      navigate('review', validPlan);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to prepare your review. Please try again.');
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <main className="flex-1 bg-zinc-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <button type="button" disabled={busy} onClick={() => view === 'review' && validPlan ? navigate('billing', validPlan) : onPlans()} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950 disabled:opacity-50"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> {view === 'review' && validPlan ? 'Back to billing' : 'Back to plans'}</button>
        <div className="border-b border-zinc-200 pb-6">
          <p className="mb-2 text-xs font-semibold uppercase text-blue-800">Subscription &amp; Billing</p>
          <h2 className="text-2xl font-bold text-zinc-950">{view === 'billing' ? 'Billing details' : 'Review your subscription'}</h2>
          <p className="mt-2 text-sm text-zinc-600">{validPlan ? `${validPlan === 'gold' ? 'Gold' : 'Platinum'} monthly plan` : 'Select a plan to continue.'}</p>
        </div>
        {!validPlan ? <button type="button" onClick={onPlans} className={`${buttonClass} mt-7 bg-blue-950 text-white hover:bg-blue-900`}>Choose a plan</button> : view === 'billing' ? (
          <form onSubmit={requestQuote} noValidate className="py-7">
            <h3 className="text-base font-semibold text-zinc-950">Billing information</h3>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div><label htmlFor="billing-first-name" className="mb-2 block text-sm font-semibold text-zinc-800">First name</label><input id="billing-first-name" autoComplete="given-name" disabled={busy} value={firstName} onChange={event => { setFirstName(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div><label htmlFor="billing-last-name" className="mb-2 block text-sm font-semibold text-zinc-800">Last name</label><input id="billing-last-name" autoComplete="family-name" disabled={busy} value={lastName} onChange={event => { setLastName(event.target.value); setQuote(null); }} className={fieldClass} /></div>
            </div>
            <div className="mt-5"><label htmlFor="billing-address" className="mb-2 block text-sm font-semibold text-zinc-800">Full address</label><textarea id="billing-address" autoComplete="street-address" rows={4} disabled={busy} value={address} onChange={event => { setAddress(event.target.value); setQuote(null); }} className={`${fieldClass} resize-y`} /></div>
            {error && <p role="alert" className="mt-5 text-sm text-red-700">{error}</p>}
            <div className="mt-6 flex flex-wrap gap-3"><button type="submit" disabled={busy} className={`${buttonClass} bg-blue-950 text-white hover:bg-blue-900`}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}{busy ? 'Preparing review...' : 'Continue'}</button>{needsSignIn && <button type="button" onClick={onSignIn} className={`${buttonClass} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100`}>Sign in</button>}</div>
          </form>
        ) : !activeQuote ? (
          <div className="py-7"><p className="text-sm text-zinc-600">Enter your billing details to review your subscription.</p><button type="button" onClick={() => navigate('billing', validPlan)} className={`${buttonClass} mt-5 bg-blue-950 text-white hover:bg-blue-900`}>Enter billing details</button></div>
        ) : (
          <div className="py-7">
            <section aria-labelledby="review-plan-title" className="border-b border-zinc-200 pb-6">
              <div className="flex flex-wrap items-start justify-between gap-4"><div><h3 id="review-plan-title" className="text-base font-semibold text-zinc-950">{activeQuote.plan === 'gold' ? 'Gold' : 'Platinum'} plan</h3><p className="mt-1 text-sm text-zinc-600">Monthly subscription</p></div><p className="text-sm text-zinc-600">Estimated start date: <span className="font-semibold text-zinc-900">{new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${activeQuote.startDate}T00:00:00Z`))}</span></p></div>
            </section>
            <section aria-labelledby="review-billing-title" className="border-b border-zinc-200 py-6"><div className="flex items-start justify-between gap-4"><div><h3 id="review-billing-title" className="text-sm font-semibold text-zinc-950">Billing details</h3><p className="mt-2 text-sm text-zinc-700">{firstName.trim()} {lastName.trim()}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-zinc-600">{address.trim()}</p></div><button type="button" onClick={() => navigate('billing', validPlan)} className="shrink-0 text-sm font-semibold text-blue-800 hover:underline">Edit</button></div></section>
            <section aria-labelledby="review-total-title" className="py-6"><h3 id="review-total-title" className="text-sm font-semibold text-zinc-950">Payment summary</h3><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-4"><dt className="text-zinc-600">Plan amount</dt><dd className="font-medium text-zinc-900">{money(activeQuote.amount)}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-600">Tax (18%)</dt><dd className="font-medium text-zinc-900">{money(activeQuote.tax)}</dd></div><div className="flex justify-between gap-4 border-t border-zinc-200 pt-4"><dt className="font-semibold text-zinc-950">Total / month</dt><dd className="text-lg font-bold text-zinc-950">{money(activeQuote.total)}</dd></div></dl></section>
            <p className="flex items-center gap-2 text-sm text-zinc-600"><LockKeyhole className="h-4 w-4" aria-hidden="true" /> Razorpay checkout is not yet configured.</p>
            <button type="button" disabled className={`${buttonClass} mt-5 w-full bg-blue-950 text-white sm:w-auto`}>Proceed to pay</button>
          </div>
        )}
      </div>
    </main>
  );
}