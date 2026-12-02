import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import { clearSessionCookie, readSession, sessionCookie } from './authSession.ts';

interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface AuthEnv {
  DB: unknown;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  AUTH_SESSION_KEY?: string;
  AUTH_RATE_GATE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
}

const emailValid = (value: unknown): value is string => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const passwordValid = (value: unknown): value is string => typeof value === 'string' && value.length >= 8 && value.length <= 128;
const billingFieldValid = (value: unknown, maximum: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= maximum && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);

function ticketToken(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let token = '';
  while (token.length < 12) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < 252) token += alphabet[byte % alphabet.length];
      if (token.length === 12) break;
    }
  }
  return token;
}

function reply(body: object, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { status, headers });
}

function database(env: AuthEnv) {
  return env.DB as { prepare(query: string): Statement };
}

async function accountId(env: AuthEnv, userId: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = crypto.getRandomValues(new Uint32Array(2));
    const value = (BigInt(bytes[0]) << 32n) | BigInt(bytes[1]);
    const id = String(100000000000n + value % 900000000000n);
    await database(env).prepare('INSERT OR IGNORE INTO auth_accounts (user_id, account_id) VALUES (?, ?)').bind(userId, id).run();
    const row = await database(env).prepare('SELECT account_id FROM auth_accounts WHERE user_id = ?').bind(userId).first<{ account_id: string }>();
    if (row) return row.account_id;
  }
  throw new Error('Unable to allocate account ID');
}

async function parseBody(request: Request): Promise<Record<string, unknown> | Response> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return reply({ error: 'Content-Type must be application/json.' }, 415);
  try {
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let length = 0;
    let text = '';
    if (reader) {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        length += chunk.value.byteLength;
        if (length > 4096) {
          await reader.cancel();
          return reply({ error: 'Request body is too large.' }, 413);
        }
        text += decoder.decode(chunk.value, { stream: true });
      }
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    if (!value || typeof value !== 'object' || Array.isArray(value)) return reply({ error: 'Invalid request.' }, 400);
    return value as Record<string, unknown>;
  } catch {
    return reply({ error: 'Invalid request.' }, 400);
  }
}

function fields(input: Record<string, unknown>, expected: string[]): boolean {
  return Object.keys(input).every(key => expected.includes(key)) && expected.every(key => Object.hasOwn(input, key));
}

async function restore(client: SupabaseClient, request: Request, purpose: 'account' | 'recovery', secret: string): Promise<{ session: Session; user: User; nonce?: string } | null> {
  const saved = await readSession(request, purpose, secret);
  if (!saved) return null;
  const { data, error } = await client.auth.setSession(saved);
  if (error || !data.session) return null;
  const verified = await client.auth.getUser(data.session.access_token);
  if (verified.error || !verified.data.user) return null;
  return { session: data.session, user: verified.data.user, nonce: saved.nonce };
}

export async function handleAuth(request: Request, env: AuthEnv): Promise<Response> {
  const action = new URL(request.url).pathname.slice('/api/auth/'.length);
  const known = ['signup', 'login', 'recover', 'resend', 'verify', 'new-password', 'session', 'logout', 'billing-quote', 'payment-status', 'support-ticket'];
  if (!known.includes(action)) return reply({ error: 'API endpoint not found.' }, 404);
  if (request.method !== (action === 'session' ? 'GET' : 'POST')) return reply({ error: 'Method not allowed.' }, 405);
  if (action !== 'session' && request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'Invalid request origin.' }, 403);

  let input: Record<string, unknown> = {};
  if (action !== 'session' && action !== 'logout') {
    const parsed = await parseBody(request);
    if (parsed instanceof Response) return parsed;
    input = parsed;
  }
  if (action === 'signup' && (!fields(input, ['name', 'email', 'password']) || typeof input.name !== 'string' || input.name.trim().length < 2 || input.name.length > 100 || !emailValid(input.email) || !passwordValid(input.password))) return reply({ error: 'Enter a valid name, email, and password.' }, 400);
  if (action === 'login' && (!fields(input, ['email', 'password']) || !emailValid(input.email) || typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 128)) return reply({ error: 'Enter a valid email and password.' }, 400);
  if (action === 'recover' && (!fields(input, ['email']) || !emailValid(input.email))) return reply({ error: 'Enter a valid email address.' }, 400);
  if (action === 'resend' && (!fields(input, ['email', 'flow']) || !emailValid(input.email) || (input.flow !== 'signup' && input.flow !== 'reset'))) return reply({ error: 'Invalid request.' }, 400);
  if (action === 'verify' && (!fields(input, ['email', 'flow', 'code']) || !emailValid(input.email) || (input.flow !== 'signup' && input.flow !== 'reset') || typeof input.code !== 'string' || !/^\d{6}$/.test(input.code))) return reply({ error: 'Enter a valid email and 6-digit code.' }, 400);
  if (action === 'new-password' && (!fields(input, ['password']) || !passwordValid(input.password))) return reply({ error: 'Password must be between 8 and 128 characters.' }, 400);
  if (action === 'billing-quote' && (!fields(input, ['plan', 'firstName', 'lastName', 'address']) || (input.plan !== 'gold' && input.plan !== 'platinum') || !billingFieldValid(input.firstName, 100) || !billingFieldValid(input.lastName, 100) || !billingFieldValid(input.address, 500))) return reply({ error: 'Enter a valid plan, first name, last name, and full address.' }, 400);
  if (action === 'payment-status' && !fields(input, [])) return reply({ error: 'Invalid request.' }, 400);
  if (action === 'support-ticket' && (!fields(input, ['email', 'issue']) || !emailValid(input.email) || !billingFieldValid(input.issue, 2000))) return reply({ error: 'Enter a valid email address and describe your issue (up to 2000 characters).' }, 400);

  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.AUTH_SESSION_KEY || !env.AUTH_RATE_GATE) return reply({ error: 'Account service is not configured.' }, 503);
  const address = request.headers.get('CF-Connecting-IP');
  if (!address) return reply({ error: 'Account security is unavailable.' }, 503);
  try {
    const email = typeof input.email === 'string' ? input.email.trim() : '';
    const sendingCode = action === 'signup' || action === 'recover' || action === 'resend';
    const emailHash = sendingCode ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.toLowerCase()))), byte => byte.toString(16).padStart(2, '0')).join('') : undefined;
    const gate = env.AUTH_RATE_GATE.get(env.AUTH_RATE_GATE.idFromName(action === 'support-ticket' ? 'support-tickets' : 'global'));
    const admission = await gate.fetch(new Request('https://auth-gate.internal/', { method: 'POST', body: JSON.stringify({ client: address, emailHash }) }));
    if (admission.status === 429) return reply({ error: 'Too many requests. Please try again later.' }, 429);
    if (!admission.ok) throw new Error('Auth gate unavailable');
    if (action === 'support-ticket') {
      for (let attempt = 0; attempt < 5; attempt++) {
        const token = ticketToken();
        const saved = await database(env).prepare('INSERT INTO support_tickets (token, email, issue, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(token) DO NOTHING RETURNING token').bind(token, email, (input.issue as string).trim(), Date.now()).first<{ token: string }>();
        if (saved?.token === token) return reply({ token }, 201);
      }
      throw new Error('Unable to allocate ticket token');
    }
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== 'https:') throw new Error('Invalid Supabase URL');
    const client = createClient(url.origin, env.SUPABASE_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(10000) }) },
    });
    const secret = env.AUTH_SESSION_KEY;
    const sent = { message: 'If this address is eligible, a verification code will be sent.' };

    if (action === 'signup') {
      const { error } = await client.auth.signUp({ email, password: input.password as string, options: { data: { name: (input.name as string).trim() } } });
      if (error && error.status === 429) return reply({ error: 'Too many requests. Please try again later.' }, 429);
      if (error && error.code !== 'user_already_exists') return reply({ error: 'Unable to start signup. Please try again later.' }, 502);
      return reply(sent);
    }
    if (action === 'recover' || (action === 'resend' && input.flow === 'reset')) {
      const { error } = await client.auth.resetPasswordForEmail(email);
      if (error && error.status === 429) return reply({ error: 'Too many requests. Please try again later.' }, 429);
      if (error) return reply({ error: 'Unable to send a code. Please try again later.' }, 502);
      return reply(sent);
    }
    if (action === 'resend') {
      const { error } = await client.auth.resend({ type: 'signup', email });
      if (error && error.status === 429) return reply({ error: 'Too many requests. Please try again later.' }, 429);
      if (error && error.code !== 'user_already_exists') return reply({ error: 'Unable to send a code. Please try again later.' }, 502);
      return reply(sent);
    }
    if (action === 'login' || action === 'verify') {
      const result = action === 'login'
        ? await client.auth.signInWithPassword({ email, password: input.password as string })
        : await client.auth.verifyOtp({ email, token: input.code as string, type: input.flow === 'reset' ? 'recovery' : 'email' });
      if (result.error || !result.data.session || !result.data.user) return reply({ error: action === 'login' ? 'Invalid email or password.' : 'Invalid or expired verification code.' }, 401);
      if (action === 'verify' && input.flow === 'reset') {
        const nonce = crypto.randomUUID();
        await database(env).prepare('DELETE FROM auth_recovery_tokens WHERE expires_at <= ?').bind(Date.now()).run();
        await database(env).prepare('INSERT INTO auth_recovery_tokens (nonce, expires_at) VALUES (?, ?)').bind(nonce, Date.now() + 900000).run();
        return reply({ message: 'Email verified.' }, 200, [await sessionCookie({ ...result.data.session, nonce }, 'recovery', secret)]);
      }
      return reply({ accountId: await accountId(env, result.data.user.id) }, 200, [await sessionCookie(result.data.session, 'account', secret)]);
    }
    if (action === 'session') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Not signed in.' }, 401, [clearSessionCookie('account')]);
      return reply({ accountId: await accountId(env, current.user.id), profile: { name: typeof current.user.user_metadata.name === 'string' ? current.user.user_metadata.name : '', email: current.user.email ?? '' } }, 200, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'billing-quote') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to continue.' }, 401, [clearSessionCookie('account')]);
      const amount = input.plan === 'gold' ? 300 : 1000;
      const tax = Math.round(amount * 18 / 100);
      return reply({ plan: input.plan, currency: 'USD', amount, tax, total: amount + tax, startDate: new Date().toISOString().slice(0, 10) }, 200, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'payment-status') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to check your payment.' }, 401, [clearSessionCookie('account')]);
      return reply({ error: 'Payment verification is not configured.' }, 503, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'new-password') {
      const recovery = await restore(client, request, 'recovery', secret);
      if (!recovery?.nonce) return reply({ error: 'Start password recovery again.' }, 401, [clearSessionCookie('recovery')]);
      const consumed = await database(env).prepare('DELETE FROM auth_recovery_tokens WHERE nonce = ? AND expires_at > ? RETURNING nonce').bind(recovery.nonce, Date.now()).first<{ nonce: string }>();
      if (!consumed) return reply({ error: 'Start password recovery again.' }, 401, [clearSessionCookie('recovery')]);
      const { error } = await client.auth.updateUser({ password: input.password as string });
      await client.auth.signOut({ scope: 'local' });
      if (error) return reply({ error: 'Unable to change password. Start recovery again.' }, 502, [clearSessionCookie('recovery')]);
      return reply({ message: 'Password updated. Please sign in.' }, 200, [clearSessionCookie('recovery')]);
    }
    const current = await restore(client, request, 'account', secret);
    if (current) await client.auth.signOut({ scope: 'local' });
    return reply({ message: 'Signed out.' }, 200, [clearSessionCookie('account'), clearSessionCookie('recovery')]);
  } catch {
    return reply({ error: 'Account service is unavailable.' }, 503);
  }
}