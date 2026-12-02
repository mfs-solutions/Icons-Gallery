import { ArrowLeft, Check } from 'lucide-react';

const plans = [
  {
    name: 'Gold',
    description: 'For regular creators',
    features: [
      '100 AI generation credits/month',
      'Full standard icon library access',
      'Unlimited library icon downloads',
      'Standard AI generation models',
      'PNG and SVG downloads (where available)',
      'Personal and commercial usage',
      'Save icons to collections',
      'Access to standard styles',
      'No advertisements',
    ],
  },
  {
    name: 'Platinum',
    description: 'Best value',
    features: [
      'Unlimited AI generation credits/month',
      'Full premium icon library access',
      'Unlimited library icon downloads',
      'Premium AI generation models',
      'Advanced AI icon generation',
      'Multiple variations per generation',
      'PNG and SVG downloads (where available)',
      'Personal and commercial usage',
      'Unlimited collections',
      'Priority generation queue',
      'No advertisements',
      'Priority support',
    ],
  },
];

export default function PlansPage({ onBack, onSubscribe }: { onBack: () => void; onSubscribe: (plan: 'gold' | 'platinum') => void }) {
  return (
    <main className="flex-1 bg-zinc-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-4xl">
        <button type="button" onClick={onBack} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to generator
        </button>
        <div className="border-b border-zinc-200 pb-6">
          <p className="mb-2 text-xs font-semibold uppercase text-blue-800">My Account</p>
          <h2 className="text-2xl font-bold text-zinc-950">Plans &amp; Payments</h2>
          <p className="mt-2 text-sm text-zinc-600">Choose a plan. Its access duration is shown at checkout; payments are one-time.</p>
        </div>
        <div className="grid items-stretch gap-5 py-7 md:grid-cols-2">
          {plans.map(plan => {
            const platinum = plan.name === 'Platinum';
            return (
              <section key={plan.name} aria-labelledby={`plan-${plan.name.toLowerCase()}`} className={`flex h-full flex-col overflow-hidden rounded-lg border bg-white shadow-sm ${platinum ? 'border-blue-950' : 'border-zinc-200'}`}>
                <div className={`h-1 ${platinum ? 'bg-blue-950' : 'bg-amber-500'}`} />
                <div className="flex flex-1 flex-col p-6 sm:p-8">
                  <div>
                    <h3 id={`plan-${plan.name.toLowerCase()}`} className="text-lg font-bold text-zinc-950">{plan.name}</h3>
                    <p className="mt-1 text-sm text-zinc-600">{plan.description}</p>
                  </div>
                  <p className="mt-7 text-sm font-semibold text-zinc-800">Price depends on billing country</p>
                  <p className="mt-1 text-sm text-zinc-500">Access duration shown at checkout · one-time payment</p>
                  <div className="mt-7 flex-1 border-t border-zinc-200 pt-6">
                    <p className="text-xs font-semibold uppercase text-zinc-500">Included</p>
                    <ul className="mt-4 space-y-3">
                      {plan.features.map(feature => <li key={feature} className="flex items-start gap-3 text-sm leading-5 text-zinc-700"><Check className={`mt-0.5 h-4 w-4 shrink-0 ${platinum ? 'text-blue-800' : 'text-amber-700'}`} aria-hidden="true" /><span>{feature}</span></li>)}
                    </ul>
                  </div>
                  <button type="button" onClick={() => onSubscribe(platinum ? 'platinum' : 'gold')} className={`mt-8 min-h-11 w-full rounded-md px-4 py-2.5 text-sm font-semibold transition-colors ${platinum ? 'bg-blue-950 text-white hover:bg-blue-900' : 'border border-blue-950 bg-white text-blue-950 hover:bg-blue-50'}`}>Choose {plan.name}</button>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}