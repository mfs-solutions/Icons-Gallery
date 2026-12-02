import { createClient } from '@supabase/supabase-js';

interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
}

interface DeletionEnv {
  DB: unknown;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

type Deletion = { deleted_account_id: string; user_id: string; email: string; created_at: number };

function dbFrom(env: DeletionEnv) {
  return env.DB as { prepare(query: string): Statement; batch(statements: Statement[]): Promise<unknown> };
}

export async function finishDeletion(env: DeletionEnv, deletion: Deletion): Promise<boolean> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return false;
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== 'https:') return false;
    const admin = createClient(url.origin, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { fetch: (input, options) => fetch(input, { ...options, signal: AbortSignal.timeout(10000) }) },
    });
    const { error } = await admin.auth.admin.deleteUser(deletion.user_id);
    if (error && !((error.status === 404 || error.status === 403) && error.code === 'user_not_found')) return false;
    const db = dbFrom(env);
    await db.batch([
      db.prepare('DELETE FROM billing_profiles WHERE user_id = ?').bind(deletion.user_id),
      db.prepare('DELETE FROM purchase_checkouts WHERE user_id = ?').bind(deletion.user_id),
      db.prepare('DELETE FROM purchases WHERE user_id = ?').bind(deletion.user_id),
      db.prepare('DELETE FROM subscription_checkouts WHERE user_id = ?').bind(deletion.user_id),
      db.prepare('DELETE FROM support_tickets WHERE lower(email) = lower(?) AND created_at <= ?').bind(deletion.email, deletion.created_at),
      db.prepare('DELETE FROM auth_accounts WHERE user_id = ?').bind(deletion.user_id),
      db.prepare("UPDATE account_deletions SET user_id = NULL, email = NULL, state = 'complete', completed_at = ? WHERE deleted_account_id = ? AND state = 'pending'").bind(Date.now(), deletion.deleted_account_id),
    ]);
    return true;
  } catch { return false; }
}

export async function retryPendingDeletions(env: DeletionEnv): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  const db = dbFrom(env);
  const pending = await db.prepare("SELECT deleted_account_id, user_id, email, created_at FROM account_deletions WHERE state = 'pending' ORDER BY created_at LIMIT 20").all<Deletion>();
  for (const deletion of pending.results) await finishDeletion(env, deletion);
}