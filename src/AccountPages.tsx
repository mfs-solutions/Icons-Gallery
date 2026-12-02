import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, TriangleAlert } from 'lucide-react';

type AccountView = 'profile' | 'delete-account';
type Profile = { name: string; email: string };

interface AccountPagesProps {
  view: AccountView;
  navigate: (view: AccountView | 'generator' | 'login') => void;
  onDeleted: () => void;
}

const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const inputClass = 'w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-700';

export default function AccountPages({ view, navigate, onDeleted }: AccountPagesProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [deleted, setDeleted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setProfile(null);
    setError('');
    setMessage('');
    setDeleted(false);
    fetch('/api/auth/session', { credentials: 'same-origin', signal: controller.signal })
      .then(async response => {
        if (response.status === 401) throw new Error('Please sign in to view your account.');
        if (!response.ok) throw new Error('Unable to load your account. Please try again.');
        const result = await response.json();
        if (typeof result.profile?.name !== 'string' || typeof result.profile?.email !== 'string') throw new Error('Profile details are unavailable.');
        return result.profile as Profile;
      })
      .then(result => { setProfile(result); setName(result.name); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load your account.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [view, loadAttempt]);

  const confirmAction = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const deleting = view === 'delete-account';
      const response = await fetch(deleting ? '/api/auth/delete-account' : '/api/auth/profile', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deleting ? { reason } : { name }),
      });
      if (response.status === 404) throw new Error(deleting ? 'Account deletion is not available yet.' : 'Profile updates are not available yet.');
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to complete your request. Please try again.');
      if (deleting) {
        if (result.deleted !== true) throw new Error('Account deletion could not be confirmed.');
        setDeleted(true);
        setProfile(null);
        onDeleted();
        setMessage('Your account has been deleted.');
      } else {
        if (typeof result.name !== 'string') throw new Error('Profile update could not be confirmed.');
        setProfile(previous => previous ? { ...previous, name: result.name } : null);
        setName(result.name);
        setMessage('Your name has been updated.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete your request. Please try again.');
    } finally {
      dialog.current?.close();
      setBusy(false);
    }
  };

  const isDelete = view === 'delete-account';

  return (
    <main className="flex-1 bg-zinc-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <button type="button" onClick={() => navigate(isDelete ? 'profile' : 'generator')} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-blue-950">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {isDelete ? 'Back to profile' : 'Back to generator'}
        </button>
        <div className="border-b border-zinc-200 pb-6">
          <p className="mb-2 text-xs font-semibold uppercase text-blue-800">My Account</p>
          <h2 className="text-2xl font-bold text-zinc-950">{isDelete ? 'Delete account' : 'My profile'}</h2>
          <p className="mt-2 text-sm text-zinc-600">{isDelete ? 'Permanently remove your account.' : 'Manage your personal information.'}</p>
        </div>

        {loading ? <div role="status" className="flex items-center gap-2 py-10 text-sm text-zinc-600"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading account...</div> : (
          <>
            {error && <p role="alert" className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
            {message && <p role="status" className="mt-6 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
            {!profile && !deleted && <div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={() => setLoadAttempt(attempt => attempt + 1)} className={`${buttonClass} bg-blue-950 text-white hover:bg-blue-900`}>Retry</button><button type="button" onClick={() => navigate('login')} className={`${buttonClass} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`}>Sign in</button></div>}
            {deleted && <button type="button" onClick={() => navigate('login')} className={`${buttonClass} mt-5 bg-blue-950 text-white hover:bg-blue-900`}>Return to sign in</button>}
            {profile && !isDelete && <>
              <form className="border-b border-zinc-200 py-7" onSubmit={event => { event.preventDefault(); setError(''); setMessage(''); dialog.current?.showModal(); }}>
                <h3 className="text-base font-semibold text-zinc-950">Personal information</h3>
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <div><label htmlFor="profile-name" className="mb-2 block text-sm font-semibold text-zinc-800">Name</label><input id="profile-name" autoComplete="name" maxLength={100} value={name} onChange={event => setName(event.target.value)} className={inputClass} /></div>
                  <div><label htmlFor="profile-email" className="mb-2 block text-sm font-semibold text-zinc-800">Email</label><input id="profile-email" type="email" value={profile.email} readOnly className={`${inputClass} bg-zinc-100 text-zinc-600`} /></div>
                </div>
                <button type="submit" disabled={busy || name === profile.name} className={`${buttonClass} mt-5 bg-blue-950 text-white hover:bg-blue-900`}>Save changes</button>
              </form>
              <section className="py-7" aria-labelledby="delete-section-title">
                <h3 id="delete-section-title" className="text-base font-semibold text-zinc-950">Delete account</h3>
                <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-600">Deleting your account removes your account data and cannot be undone. Your deletion reason and account ID prefixed with DL- are retained.</p>
                <button type="button" onClick={() => navigate('delete-account')} className={`${buttonClass} mt-5 border border-red-300 bg-white text-red-700 hover:bg-red-50`}>Delete Account</button>
              </section>
            </>}
            {profile && isDelete && <form className="py-7" onSubmit={event => { event.preventDefault(); setError(''); setMessage(''); dialog.current?.showModal(); }}>
              <div className="flex items-start gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-4 text-red-900">
                <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <p className="text-sm leading-6">Deleting your account removes your account data and cannot be undone. Your deletion reason and account ID prefixed with DL- are retained.</p>
              </div>
              <div className="mt-7"><label htmlFor="delete-reason" className="mb-2 block text-sm font-semibold text-zinc-800">Reason for leaving <span className="font-normal text-zinc-500">(optional)</span></label><textarea id="delete-reason" rows={5} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} className={`${inputClass} resize-y`} /></div>
              <button type="submit" disabled={busy} className={`${buttonClass} mt-5 bg-red-700 text-white hover:bg-red-800`}>Delete Account</button>
            </form>}
          </>
        )}
      </div>
      <dialog ref={dialog} aria-labelledby="account-dialog-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50" onCancel={event => { if (busy) event.preventDefault(); }}>
        <div className="p-6">
          <h3 id="account-dialog-title" className="text-lg font-bold">{isDelete ? 'Delete your account?' : 'Save your changes?'}</h3>
          <p className="mt-3 text-sm leading-6 text-zinc-600">{isDelete ? 'Your account data will be permanently deleted. Your deletion reason and account ID prefixed with DL- will be retained. This cannot be undone.' : 'Confirm that you want to update your name.'}</p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()} className={`${buttonClass} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => void confirmAction()} className={`${buttonClass} ${isDelete ? 'bg-red-700 hover:bg-red-800' : 'bg-blue-950 hover:bg-blue-900'} text-white`}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}{busy ? (isDelete ? 'Deleting...' : 'Saving...') : (isDelete ? 'Confirm Delete' : 'Confirm Save')}</button>
          </div>
        </div>
      </dialog>
    </main>
  );
}