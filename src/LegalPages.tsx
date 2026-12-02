import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

type LegalView = 'privacy-policy' | 'terms-and-conditions' | 'refund-policy';

const pages: { view: LegalView; title: string; path: string }[] = [
  { view: 'privacy-policy', title: 'Privacy Policy', path: '/privacy-policy' },
  { view: 'terms-and-conditions', title: 'Terms & Conditions', path: '/terms-and-conditions' },
  { view: 'refund-policy', title: 'Refund & Cancellation Policy', path: '/refund-policy' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="border-t border-zinc-200 py-6"><h3 className="text-base font-semibold text-zinc-950">{title}</h3><div className="mt-3 space-y-3 text-sm leading-7 text-zinc-700">{children}</div></section>;
}

function Contact() {
  return <address className="not-italic">Akhil P, Founder / Owner<br />Akhil Nivas, Mannur, Porora PO<br />Mattannur, Kannur, Kerala, India 670702<br /><a href="mailto:support@agtrenz.com" className="break-all font-medium text-blue-800 underline underline-offset-2">support@agtrenz.com</a><br /><a href="tel:+919746109569" className="font-medium text-blue-800 underline underline-offset-2">+91 9746109569</a></address>;
}

export default function LegalPages({ view, navigate }: { view: LegalView; navigate: (view: LegalView | 'home') => void }) {
  const page = pages.find(item => item.view === view)!;
  return (
    <main className="flex-1 bg-zinc-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-5xl">
        <a href="/" onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); navigate('home'); } }} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to home</a>
        <div className="border-b border-zinc-200 pb-7"><p className="mb-2 text-xs font-semibold uppercase text-blue-800">Icons Gallery</p><h2 className="text-2xl font-bold text-zinc-950 sm:text-3xl">{page.title}</h2><p className="mt-3 text-sm text-zinc-500">Last updated: 2 December 2026</p></div>
        <div className="grid gap-8 pt-7 md:grid-cols-[200px_minmax(0,1fr)] md:gap-12">
          <nav aria-label="Legal pages" className="flex flex-wrap gap-2 md:flex-col md:items-stretch">{pages.map(item => <a key={item.view} href={item.path} aria-current={item.view === view ? 'page' : undefined} onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); navigate(item.view); } }} className={`rounded-md px-3 py-2 text-sm font-medium ${item.view === view ? 'bg-blue-950 text-white' : 'text-zinc-600 hover:bg-zinc-200 hover:text-zinc-950'}`}>{item.title}</a>)}</nav>
          <article className="min-w-0 pb-12">
            {view === 'privacy-policy' && <>
              <p className="pb-6 text-sm leading-7 text-zinc-700">Icons Gallery is operated by Akhil P. This policy explains how information is handled when you use our website, create an account, contact support, or use our services.</p>
              <Section title="Information we collect"><p>We collect information you provide, including your name, email address, account details, billing name and address, support requests, and any reason you provide when requesting account deletion. Account credentials are managed by our authentication provider.</p><p>We also process technical information such as IP addresses and request activity to operate and protect the service. Icon searches and generation requests are processed to provide results; generation prompts may be sent to an AI provider.</p></Section>
              <Section title="How we use information"><p>We use information to provide and secure accounts, deliver requested services, manage billing and subscriptions, respond to support requests, prevent misuse, and meet applicable legal obligations.</p></Section>
              <Section title="Service providers"><p>We use service providers for hosting, storage, authentication, email delivery, and AI generation. These include Cloudflare, Supabase, Resend, Google and Leonardo, as applicable to the service used. When payment services are enabled, Razorpay processes payment information; we do not request full payment-card details on our own forms.</p><p>Providers may process information in locations where they operate, subject to their own terms and applicable safeguards.</p></Section>
              <Section title="Retention and deletion"><p>We retain information as needed to provide the service, resolve requests, maintain security, and comply with applicable obligations. When you request account deletion, we may retain your deletion reason and a deleted account reference prefixed with DL-. Billing or transaction records may need to be retained where required by law.</p></Section>
              <Section title="Your choices and rights"><p>You may contact us to request access, correction, or deletion of your information, subject to applicable law and any required retention. You can also request cancellation of a subscription using the contact details below.</p></Section>
              <Section title="Security and changes"><p>We use reasonable measures to protect information, but no online service can guarantee absolute security. We may update this policy and will publish the revised version on this page.</p></Section>
              <Section title="Contact"><Contact /></Section>
            </>}
            {view === 'terms-and-conditions' && <>
              <p className="pb-6 text-sm leading-7 text-zinc-700">These terms govern your use of Icons Gallery, operated by Akhil P. By using the service, you agree to these terms and our Privacy Policy.</p>
              <Section title="Using the service"><p>Icons Gallery provides online tools for searching, generating, and exporting icons. You are responsible for your use of the service and for ensuring that you have the right to submit any content you provide.</p><p>Do not use the service unlawfully, interfere with its operation, attempt unauthorized access, or misuse its resources. We may apply reasonable security and usage limits.</p></Section>
              <Section title="Accounts"><p>You are responsible for keeping your account credentials secure and for activity under your account. Contact us promptly if you suspect unauthorized access. Account access may be restricted where necessary to protect the service or comply with law.</p></Section>
              <Section title="Subscriptions and billing"><p>When paid subscriptions are available, the selected plan, billing frequency, price, applicable tax, and total are shown before payment. Subscriptions renew at the stated billing frequency until cancelled. Payments are handled by the payment provider.</p><p>To request cancellation, contact us using the details below. Cancellation stops future renewals; access continues until the end of the paid billing period. Refund eligibility is described in the Refund &amp; Cancellation Policy.</p></Section>
              <Section title="Icons and third-party rights"><p>Some library assets are provided by third parties and may have their own licensing or attribution requirements. Check the applicable license before using or distributing an asset. AI-generated results may not be unique or free from third-party rights; you are responsible for reviewing their suitability for your use.</p></Section>
              <Section title="Availability and liability"><p>Features and availability may change, and the service may be interrupted for maintenance or reasons outside our control. To the extent permitted by applicable law, the service is provided without a guarantee that it will be uninterrupted or error-free. Nothing in these terms limits rights that cannot lawfully be excluded.</p></Section>
              <Section title="Changes and contact"><p>We may update these terms and will publish the current version on this page. For questions or subscription requests, contact:</p><Contact /></Section>
            </>}
            {view === 'refund-policy' && <>
              <p className="pb-6 text-sm leading-7 text-zinc-700">This policy applies to Icons Gallery subscriptions operated by Akhil P. Refund windows are measured from the time of the original subscription payment, not from later monthly renewals.</p>
              <Section title="Cancellation"><p>To cancel, email <a href="mailto:support@agtrenz.com" className="font-medium text-blue-800 underline underline-offset-2">support@agtrenz.com</a> with your account email and subscription details. Cancellation stops future renewals, and access continues until the end of the paid billing period.</p><p>Send your cancellation request before the next renewal to avoid a further charge.</p></Section>
              <Section title="Refund eligibility"><p>Refund percentages are calculated on the original subscription payment, including tax:</p><div className="overflow-x-auto"><table className="w-full min-w-[400px] border-collapse text-left text-sm"><thead><tr className="border-b border-zinc-300 text-zinc-950"><th scope="col" className="py-3 pr-4 font-semibold">Time since original subscription</th><th scope="col" className="py-3 font-semibold">Refund</th></tr></thead><tbody><tr className="border-b border-zinc-200"><td className="py-3 pr-4">Within 12 hours</td><td className="py-3">100%</td></tr><tr className="border-b border-zinc-200"><td className="py-3 pr-4">After 12 hours, up to 15 days</td><td className="py-3">55% (45% deduction)</td></tr><tr className="border-b border-zinc-200"><td className="py-3 pr-4">After 15 days, up to 20 days</td><td className="py-3">25% (75% deduction)</td></tr><tr><td className="py-3 pr-4">After 20 days</td><td className="py-3">No refund</td></tr></tbody></table></div><p>These windows do not restart with monthly renewal payments. Applicable consumer rights that cannot lawfully be excluded remain unaffected.</p></Section>
              <Section title="Requesting a refund"><p>Contact <a href="mailto:support@agtrenz.com" className="font-medium text-blue-800 underline underline-offset-2">support@agtrenz.com</a> with your account email, subscription details, and reason for the request. Do not send card numbers, passwords, or verification codes by email.</p><p>Approved refunds are processed within two working days. The time taken for funds to appear may depend on the payment provider and your bank.</p></Section>
              <Section title="Contact"><Contact /></Section>
            </>}
          </article>
        </div>
      </div>
    </main>
  );
}