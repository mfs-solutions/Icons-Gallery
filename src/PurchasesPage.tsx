import { useEffect, useState } from 'react';
import { ArrowLeft, CircleCheck, CircleX, Clock3, LoaderCircle, ReceiptText, RotateCw } from 'lucide-react';

type Purchase = {
  id: string;
  plan_id: number;
  plan_name: 'Gold' | 'Platinum';
  plan_snapshot: string;
  amount_paid: number;
  currency_code: string;
  payment_status: 'paid' | 'refunded' | 'partially_refunded';
  purchase_status: 'active' | 'expired' | 'refunded';
  purchased_at: string;
  access_starts_at: string;
  access_expires_at: string;
  refund_amount: number;
  refunded_at: string | null;
};

interface PurchasesPageProps {
  onBack: () => void;
  onPlans: () => void;
  onSignIn: () => void;
}

const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unavailable' : new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

function priceLabel(purchase: Purchase): string {
  let symbol = '';
  try {
    const snapshot: unknown = JSON.parse(purchase.plan_snapshot);
    if (snapshot && typeof snapshot === 'object' && typeof (snapshot as { currencySymbol?: unknown }).currencySymbol === 'string') symbol = (snapshot as { currencySymbol: string }).currencySymbol;
  } catch { }
  const minorUnits = new Intl.NumberFormat('en', { style: 'currency', currency: purchase.currency_code }).resolvedOptions().maximumFractionDigits;
  const number = new Intl.NumberFormat('en', { minimumFractionDigits: minorUnits, maximumFractionDigits: minorUnits }).format(purchase.amount_paid);
  return `${symbol}${number} ${purchase.currency_code}`;
}

export default function PurchasesPage({ onBack, onPlans, onSignIn }: PurchasesPageProps) {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNeedsSignIn(false);
    setError('');
    fetch('/api/auth/purchases', { credentials: 'same-origin', signal: controller.signal })
      .then(async response => {
        if (response.status === 401) { setNeedsSignIn(true); throw new Error('Sign in to view your purchases.'); }
        if (!response.ok) throw new Error('Unable to load purchase history. Please try again.');
        const result = await response.json();
        if (!Array.isArray(result.purchases)) throw new Error('Purchase history is unavailable.');
        return result.purchases as Purchase[];
      })
      .then(setPurchases)
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load purchase history.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="flex-1 bg-zinc-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-5xl">
        <button type="button" onClick={onBack} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to account</button>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-6">
          <div><p className="mb-2 text-xs font-semibold uppercase text-blue-800">My Account</p><h2 className="text-2xl font-bold text-zinc-950">Purchases</h2><p className="mt-2 text-sm text-zinc-600">One-time plan payments and access periods.</p></div>
          <button type="button" onClick={onPlans} className="inline-flex min-h-10 items-center gap-2 rounded-md bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"><RotateCw className="h-4 w-4" aria-hidden="true" /> Buy or renew</button>
        </div>
        {loading && <p role="status" className="flex items-center gap-2 py-10 text-sm text-zinc-600"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading purchases...</p>}
        {!loading && error && <div className="mt-6 border-y border-red-200 py-5"><p role="alert" className="text-sm text-red-800">{error}</p><div className="mt-4 flex gap-3"><button type="button" onClick={() => setAttempt(value => value + 1)} className="rounded-md bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">Try again</button>{needsSignIn && <button type="button" onClick={onSignIn} className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50">Sign in</button>}</div></div>}
        {!loading && !error && !purchases.length && <div className="py-16 text-center"><ReceiptText className="mx-auto h-8 w-8 text-zinc-400" aria-hidden="true" /><h3 className="mt-4 text-base font-semibold text-zinc-950">No purchases yet</h3><p className="mt-2 text-sm text-zinc-600">Your completed plan payments will appear here.</p><button type="button" onClick={onPlans} className="mt-5 rounded-md bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900">View plans</button></div>}
        {!loading && !error && purchases.length > 0 && <div className="divide-y divide-zinc-200">
          {purchases.map(purchase => {
            const refunded = purchase.purchase_status === 'refunded' || purchase.payment_status !== 'paid';
            const active = purchase.purchase_status === 'active';
            const StateIcon = refunded ? CircleX : active ? CircleCheck : Clock3;
            const stateClass = refunded ? 'text-red-700' : active ? 'text-emerald-700' : 'text-zinc-600';
            return <article key={purchase.id} className="grid gap-4 py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h3 className="text-base font-semibold text-zinc-950">{purchase.plan_name} plan</h3><span className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${stateClass}`}><StateIcon className="h-3.5 w-3.5" aria-hidden="true" />{purchase.purchase_status}</span></div><p className="mt-2 text-sm text-zinc-700">{priceLabel(purchase)} <span className="text-zinc-500">· payment {purchase.payment_status}</span></p><dl className="mt-3 grid gap-x-8 gap-y-2 text-xs text-zinc-600 sm:grid-cols-3"><div><dt className="inline">Purchased </dt><dd className="inline font-medium text-zinc-800">{dateLabel(purchase.purchased_at)}</dd></div><div><dt className="inline">Access began </dt><dd className="inline font-medium text-zinc-800">{dateLabel(purchase.access_starts_at)}</dd></div><div><dt className="inline">Access through </dt><dd className="inline font-medium text-zinc-800">{dateLabel(purchase.access_expires_at)}</dd></div></dl></div>
              <p className="max-w-[13rem] break-all text-right text-[11px] text-zinc-500">Receipt {purchase.id}</p>
            </article>;
          })}
        </div>}
      </div>
    </main>
  );
}
