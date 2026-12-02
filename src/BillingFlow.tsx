import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, LockKeyhole } from 'lucide-react';
import { isSupportedCountry, type CountryCode } from 'libphonenumber-js/min';

type Plan = 'gold' | 'platinum';
export type Quote = { plan: Plan; currency: string; currencySymbol: string; minorUnits: number; exchangeRate: number; platformPercent: number; usdCents: number; amount: number; platformCharge: number; total: number; quoteId: string; startDate: string };

interface BillingFlowProps {
  view: 'billing' | 'review';
  plan: string | null;
  navigate: (view: 'billing' | 'review', plan: Plan) => void;
  onPlans: () => void;
  onSignIn: () => void;
  onPaymentReturn: () => void;
}

const fieldClass = 'w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-700';
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const money = (amount: number, quote: Quote) => `${quote.currencySymbol}${new Intl.NumberFormat('en-US', { minimumFractionDigits: quote.minorUnits, maximumFractionDigits: quote.minorUnits }).format(amount / 10 ** quote.minorUnits)}`;
type Country = { country_name: string; iso_code_2: string; mobile_code: string | null };

export function PaymentSummary({ quote }: { quote: Quote }) {
  return <section aria-labelledby="review-total-title" className="py-6"><h3 id="review-total-title" className="text-sm font-semibold text-zinc-950">Payment summary</h3><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-4"><dt className="text-zinc-600">Plan amount (USD)</dt><dd className="font-medium text-zinc-900">${(quote.usdCents / 100).toFixed(2)}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-600">Exchange rate</dt><dd className="text-right font-medium text-zinc-900">1 USD = {quote.currencySymbol}{quote.exchangeRate} {quote.currency}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-600">Converted plan amount</dt><dd className="font-medium text-zinc-900">{money(quote.amount, quote)}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-600">Platform charge ({quote.platformPercent}%)</dt><dd className="font-medium text-zinc-900">{money(quote.platformCharge, quote)}</dd></div><div className="flex justify-between gap-4 border-t border-zinc-200 pt-4"><dt className="font-semibold text-zinc-950">Total / month</dt><dd className="text-right text-lg font-bold text-zinc-950">{money(quote.total, quote)} <span className="text-xs font-medium text-zinc-500">{quote.currency}</span></dd></div></dl></section>;
}

type RazorpayResult = { razorpay_payment_id: string; razorpay_signature: string };
type RazorpayOptions = { key: string; subscription_id: string; name: string; description: string; prefill: { name: string; email: string; contact: string }; handler: (result: RazorpayResult) => void; modal: { ondismiss: () => void }; theme: { color: string } };
declare global { interface Window { Razorpay?: new (options: RazorpayOptions) => { open(): void } } }

async function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error('Unable to load payment checkout. Please try again.')); };
    document.head.appendChild(script);
  });
  if (!window.Razorpay) throw new Error('Unable to load payment checkout. Please try again.');
}

export default function BillingFlow({ view, plan, navigate, onPlans, onSignIn, onPaymentReturn }: BillingFlowProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [country, setCountry] = useState<CountryCode | ''>('');
  const [countries, setCountries] = useState<Country[]>([]);
  const [loadingCountries, setLoadingCountries] = useState(true);
  const [countryError, setCountryError] = useState('');
  const [countryAttempt, setCountryAttempt] = useState(0);
  const [savedPhone, setSavedPhone] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const pendingRequest = useRef<AbortController | null>(null);
  const validPlan = plan === 'gold' || plan === 'platinum' ? plan : null;
  const activeQuote = quote?.plan === validPlan ? quote : null;
  const selectedCountry = countries.find(item => item.iso_code_2 === country);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingCountries(true);
    setCountryError('');
    fetch('/api/countries', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load countries. Please try again.');
        const result = await response.json();
        if (!Array.isArray(result.countries) || !result.countries.length || result.countries.some((item: Country) => !item || typeof item.country_name !== 'string' || typeof item.iso_code_2 !== 'string' || (item.mobile_code !== null && typeof item.mobile_code !== 'string'))) throw new Error('Unable to load countries. Please try again.');
        return result.countries as Country[];
      })
      .then(setCountries)
      .catch(cause => { if (!controller.signal.aborted) setCountryError(cause instanceof Error ? cause.message : 'Unable to load countries.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingCountries(false); });
    return () => controller.abort();
  }, [countryAttempt]);

  useEffect(() => {
    if (!savedPhone || !selectedCountry) return;
    const prefix = selectedCountry.mobile_code?.replace(/[^\d+]/g, '') ?? '';
    setPhone(prefix && savedPhone.startsWith(prefix) ? savedPhone.slice(prefix.length) : savedPhone);
    setSavedPhone('');
  }, [savedPhone, selectedCountry]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/billing-details', { credentials: 'same-origin', signal: controller.signal })
      .then(async response => {
        if (response.status === 401) { setNeedsSignIn(true); throw new Error('Please sign in to view billing details.'); }
        if (!response.ok) throw new Error('Unable to load billing details. Please try again.');
        return response.json();
      })
      .then(result => {
        if (typeof result.email !== 'string' || !result.email) throw new Error('Unable to load your account email.');
        setEmail(result.email);
        if (result.billing) {
          const saved = result.billing;
          setFirstName(typeof saved.firstName === 'string' ? saved.firstName : '');
          setLastName(typeof saved.lastName === 'string' ? saved.lastName : '');
          setCountry(typeof saved.country === 'string' && isSupportedCountry(saved.country) ? saved.country : '');
          setSavedPhone(typeof saved.phone === 'string' ? saved.phone : '');
          setAddressLine1(typeof saved.addressLine1 === 'string' ? saved.addressLine1 : '');
          setAddressLine2(typeof saved.addressLine2 === 'string' ? saved.addressLine2 : '');
          setCity(typeof saved.city === 'string' ? saved.city : '');
          setRegion(typeof saved.state === 'string' ? saved.state : '');
          setPostalCode(typeof saved.postalCode === 'string' ? saved.postalCode : '');
        }
      })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load billing details.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingDetails(false); });
    return () => controller.abort();
  }, []);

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
        body: JSON.stringify({ plan: validPlan, firstName, lastName, country, phone, addressLine1, addressLine2, city, state: region, postalCode }), signal: controller.signal,
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 401) setNeedsSignIn(true);
      if (!response.ok) throw new Error(result.error || 'Unable to prepare your review. Please try again.');
      if (result.plan !== validPlan || typeof result.currency !== 'string' || !/^[A-Z]{3}$/.test(result.currency) || typeof result.currencySymbol !== 'string' || !result.currencySymbol || !Number.isInteger(result.minorUnits) || result.minorUnits < 0 || result.minorUnits > 3 || !Number.isFinite(result.exchangeRate) || !Number.isFinite(result.platformPercent) || !Number.isSafeInteger(result.usdCents) || !Number.isSafeInteger(result.amount) || !Number.isSafeInteger(result.platformCharge) || !Number.isSafeInteger(result.total) || typeof result.quoteId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(result.startDate)) throw new Error('Unable to verify your plan details. Please try again.');
      setQuote(result as Quote);
      navigate('review', validPlan);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to prepare your review. Please try again.');
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const startCheckout = async () => {
    if (busy || !activeQuote) return;
    setBusy(true);
    setError('');
    let opened = false;
    try {
      const response = await fetch('/api/auth/payment-checkout', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoteId: activeQuote.quoteId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to start checkout.');
      if (typeof result.keyId !== 'string' || typeof result.subscriptionId !== 'string' || typeof result.name !== 'string' || typeof result.email !== 'string' || typeof result.contact !== 'string') throw new Error('Unable to start checkout.');
      await loadRazorpay();
      const Razorpay = window.Razorpay;
      if (!Razorpay) throw new Error('Unable to load payment checkout.');
      const checkout = new Razorpay({
        key: result.keyId, subscription_id: result.subscriptionId, name: 'Icons Gallery', description: `${activeQuote.plan === 'gold' ? 'Gold' : 'Platinum'} monthly subscription`,
        prefill: { name: result.name, email: result.email, contact: result.contact }, theme: { color: '#172554' },
        handler: payment => {
          void fetch('/api/auth/payment-verify', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paymentId: payment.razorpay_payment_id, signature: payment.razorpay_signature }), signal: AbortSignal.timeout(15000),
          }).catch(() => {}).finally(onPaymentReturn);
        },
        modal: { ondismiss: onPaymentReturn },
      });
      checkout.open();
      opened = true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to start checkout. Please try again.');
    } finally { if (!opened) setBusy(false); }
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
            {loadingDetails && <p role="status" className="mt-5 flex items-center gap-2 text-sm text-zinc-600"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading billing details...</p>}
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div><label htmlFor="billing-first-name" className="mb-2 block text-sm font-semibold text-zinc-800">First name</label><input id="billing-first-name" autoComplete="given-name" disabled={busy || loadingDetails} value={firstName} onChange={event => { setFirstName(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div><label htmlFor="billing-last-name" className="mb-2 block text-sm font-semibold text-zinc-800">Last name</label><input id="billing-last-name" autoComplete="family-name" disabled={busy || loadingDetails} value={lastName} onChange={event => { setLastName(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div><label htmlFor="billing-country" className="mb-2 block text-sm font-semibold text-zinc-800">Country</label><select id="billing-country" autoComplete="country" disabled={busy || loadingDetails || loadingCountries || !!countryError} value={country} onChange={event => { const selected = event.target.value; setCountry(isSupportedCountry(selected) ? selected : ''); setQuote(null); }} className={fieldClass}><option value="">{loadingCountries ? 'Loading countries...' : 'Select country'}</option>{countries.map(item => <option key={item.iso_code_2} value={item.iso_code_2} disabled={!isSupportedCountry(item.iso_code_2) || !item.mobile_code}>{item.country_name}{!isSupportedCountry(item.iso_code_2) || !item.mobile_code ? ' (unavailable)' : ''}</option>)}</select>{countryError && <p role="alert" className="mt-2 text-sm text-red-700">{countryError} <button type="button" onClick={() => setCountryAttempt(value => value + 1)} className="font-semibold underline">Retry</button></p>}</div>
              <div className="min-w-0"><label htmlFor="billing-phone" className="mb-2 block text-sm font-semibold text-zinc-800">Mobile number</label><div className="flex min-w-0 gap-2"><input aria-label="Country calling code" readOnly value={selectedCountry?.mobile_code ?? ''} placeholder="Code" className="w-24 shrink-0 rounded-md border border-zinc-300 bg-zinc-100 px-3 py-2.5 text-sm text-zinc-600" /><input id="billing-phone" type="tel" autoComplete="tel-national" disabled={busy || loadingDetails} value={phone} onChange={event => { setPhone(event.target.value); setQuote(null); }} className={`${fieldClass} min-w-0`} /></div></div>
              <div className="sm:col-span-2"><label htmlFor="billing-email" className="mb-2 block text-sm font-semibold text-zinc-800">Email ID</label><input id="billing-email" type="email" autoComplete="email" readOnly value={email} className={`${fieldClass} bg-zinc-100 text-zinc-600`} /></div>
            </div>
            <section aria-labelledby="billing-address-title" className="mt-8 border-t border-zinc-200 pt-6"><h3 id="billing-address-title" className="text-base font-semibold text-zinc-950">Address</h3><div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2"><label htmlFor="billing-address-line1" className="mb-2 block text-sm font-semibold text-zinc-800">Address line 1</label><input id="billing-address-line1" autoComplete="address-line1" disabled={busy || loadingDetails} value={addressLine1} onChange={event => { setAddressLine1(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div className="sm:col-span-2"><label htmlFor="billing-address-line2" className="mb-2 block text-sm font-semibold text-zinc-800">Address line 2 <span className="font-normal text-zinc-500">(optional)</span></label><input id="billing-address-line2" autoComplete="address-line2" disabled={busy || loadingDetails} value={addressLine2} onChange={event => { setAddressLine2(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div><label htmlFor="billing-city" className="mb-2 block text-sm font-semibold text-zinc-800">City</label><input id="billing-city" autoComplete="address-level2" disabled={busy || loadingDetails} value={city} onChange={event => { setCity(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div><label htmlFor="billing-state" className="mb-2 block text-sm font-semibold text-zinc-800">State / region <span className="font-normal text-zinc-500">(optional)</span></label><input id="billing-state" autoComplete="address-level1" disabled={busy || loadingDetails} value={region} onChange={event => { setRegion(event.target.value); setQuote(null); }} className={fieldClass} /></div>
              <div><label htmlFor="billing-postal" className="mb-2 block text-sm font-semibold text-zinc-800">ZIP / postal code <span className="font-normal text-zinc-500">(optional)</span></label><input id="billing-postal" autoComplete="postal-code" disabled={busy || loadingDetails} value={postalCode} onChange={event => { setPostalCode(event.target.value); setQuote(null); }} className={fieldClass} /></div>
            </div></section>
            {error && <p role="alert" className="mt-5 text-sm text-red-700">{error}</p>}
            <div className="mt-6 flex flex-wrap gap-3"><button type="submit" disabled={busy || loadingDetails || loadingCountries || !!countryError} className={`${buttonClass} bg-blue-950 text-white hover:bg-blue-900`}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}{busy ? 'Preparing review...' : 'Continue'}</button>{needsSignIn && <button type="button" onClick={onSignIn} className={`${buttonClass} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100`}>Sign in</button>}</div>
          </form>
        ) : !activeQuote ? (
          <div className="py-7"><p className="text-sm text-zinc-600">Enter your billing details to review your subscription.</p><button type="button" onClick={() => navigate('billing', validPlan)} className={`${buttonClass} mt-5 bg-blue-950 text-white hover:bg-blue-900`}>Enter billing details</button></div>
        ) : (
          <div className="py-7">
            <section aria-labelledby="review-plan-title" className="border-b border-zinc-200 pb-6">
              <div className="flex flex-wrap items-start justify-between gap-4"><div><h3 id="review-plan-title" className="text-base font-semibold text-zinc-950">{activeQuote.plan === 'gold' ? 'Gold' : 'Platinum'} plan</h3><p className="mt-1 text-sm text-zinc-600">Monthly subscription</p></div><p className="text-sm text-zinc-600">Estimated start date: <span className="font-semibold text-zinc-900">{new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${activeQuote.startDate}T00:00:00Z`))}</span></p></div>
            </section>
            <section aria-labelledby="review-billing-title" className="border-b border-zinc-200 py-6"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><h3 id="review-billing-title" className="text-sm font-semibold text-zinc-950">Billing details</h3><p className="mt-2 break-words text-sm text-zinc-700">{firstName.trim()} {lastName.trim()}</p><p className="mt-1 break-all text-sm text-zinc-600">{email}</p><p className="mt-1 break-words text-sm text-zinc-600">{selectedCountry?.mobile_code ?? ''} {phone}</p><p className="mt-1 break-words text-sm text-zinc-600">{[addressLine1, addressLine2, city, region, postalCode, selectedCountry?.country_name].map(value => value?.trim()).filter(Boolean).join(', ')}</p></div><button type="button" onClick={() => navigate('billing', validPlan)} className="shrink-0 text-sm font-semibold text-blue-800 hover:underline">Edit</button></div></section>
            <PaymentSummary quote={activeQuote} />
            <p className="flex items-center gap-2 text-sm text-zinc-600"><LockKeyhole className="h-4 w-4" aria-hidden="true" /> Secure payment with Razorpay</p>
            {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
            <button type="button" disabled={busy} onClick={() => void startCheckout()} className={`${buttonClass} mt-5 w-full bg-blue-950 text-white hover:bg-blue-900 sm:w-auto`}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}{busy ? 'Opening checkout...' : 'Proceed to pay'}</button>
            {error && <button type="button" onClick={onPaymentReturn} className={`${buttonClass} mt-5 ml-3 border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100`}>Check payment status</button>}
          </div>
        )}
      </div>
    </main>
  );
}