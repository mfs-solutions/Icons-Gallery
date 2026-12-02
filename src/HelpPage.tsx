import { useRef, useState } from 'react';
import { ArrowLeft, CircleCheck, CircleX, ExternalLink, LoaderCircle, Mail } from 'lucide-react';

type TicketResult = { kind: 'success'; token: string } | { kind: 'error'; message: string };

export default function HelpPage({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TicketResult | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/auth/support-ticket', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, issue }), signal: AbortSignal.timeout(15000),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Unable to create your ticket. Please try again.');
      if (typeof body.token !== 'string' || !/^[A-Z0-9]{12}$/.test(body.token)) throw new Error('We could not confirm your ticket. Please contact support before submitting again.');
      setResult({ kind: 'success', token: body.token });
      setIssue('');
    } catch (cause) {
      setResult({ kind: 'error', message: cause instanceof Error && cause.name === 'Error' ? cause.message : 'We could not confirm your ticket. Please contact support before submitting again.' });
    } finally {
      setBusy(false);
      dialog.current?.showModal();
    }
  };

  return (
    <main className="flex-1 bg-zinc-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <button type="button" onClick={onBack} disabled={busy} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950 disabled:opacity-50"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to generator</button>
        <div className="border-b border-zinc-200 pb-6"><p className="mb-2 text-xs font-semibold uppercase text-blue-800">My Account</p><h2 className="text-2xl font-bold text-zinc-950">Help &amp; support</h2><p className="mt-2 text-sm text-zinc-600">Contact our support team.</p></div>
        <section aria-labelledby="contact-title" className="border-b border-zinc-200 py-7">
          <h3 id="contact-title" className="text-base font-semibold text-zinc-950">Contact us</h3>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <a href="mailto:support@iconsgallery.com" className="flex min-w-0 items-center gap-3 rounded-md border border-zinc-200 bg-white px-4 py-4 text-zinc-900 hover:border-blue-300 hover:bg-blue-50"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-900"><Mail className="h-5 w-5" aria-hidden="true" /></span><span className="min-w-0"><span className="block text-sm font-semibold">Email support</span><span className="block break-all text-sm text-zinc-600">support@iconsgallery.com</span></span></a>
            <a href="https://wa.me/447599577729" target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-3 rounded-md border border-zinc-200 bg-white px-4 py-4 text-zinc-900 hover:border-emerald-300 hover:bg-emerald-50"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-emerald-50"><img src="https://cdn.jsdelivr.net/npm/simple-icons@15.20.0/icons/whatsapp.svg" alt="" className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Instant chat support</span><span className="block text-sm text-zinc-600">+44 7599 577729</span></span><ExternalLink className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" /></a>
          </div>
        </section>
        <section aria-labelledby="ticket-title" className="py-7">
          <h3 id="ticket-title" className="text-base font-semibold text-zinc-950">Create support ticket</h3>
          <form onSubmit={submit} noValidate className="mt-6 space-y-5">
            <div><label htmlFor="support-email" className="mb-2 block text-sm font-semibold text-zinc-800">Email</label><input id="support-email" type="email" autoComplete="email" disabled={busy} value={email} onChange={event => setEmail(event.target.value)} className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-700" /></div>
            <div><label htmlFor="support-issue" className="mb-2 block text-sm font-semibold text-zinc-800">Explain the issue</label><textarea id="support-issue" rows={6} disabled={busy} value={issue} onChange={event => setIssue(event.target.value)} className="w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-700" /></div>
            <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-blue-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}{busy ? 'Creating ticket...' : 'Submit ticket'}</button>
            {busy && <p role="status" className="text-sm text-zinc-600">Creating your support ticket...</p>}
          </form>
        </section>
      </div>
      <dialog ref={dialog} aria-labelledby="ticket-dialog-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50">
        {result && <div className="p-6">
          {result.kind === 'success' ? <CircleCheck className="h-7 w-7 text-emerald-700" aria-hidden="true" /> : <CircleX className="h-7 w-7 text-red-700" aria-hidden="true" />}
          <h3 id="ticket-dialog-title" className="mt-4 text-lg font-bold">{result.kind === 'success' ? 'Ticket created successfully' : 'Unable to create ticket'}</h3>
          {result.kind === 'success' ? <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 px-4 py-3"><p className="text-xs font-semibold uppercase text-zinc-500">Support token</p><p className="mt-1 break-all font-mono text-lg font-bold text-zinc-950">{result.token}</p></div> : <p role="alert" className="mt-3 text-sm leading-6 text-zinc-600">{result.message}</p>}
          <div className="mt-6 flex justify-end"><button type="button" onClick={() => dialog.current?.close()} className="min-h-10 rounded-md bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">Close</button></div>
        </div>}
      </dialog>
    </main>
  );
}