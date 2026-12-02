import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import { clearSessionCookie, readSession, sessionCookie } from './authSession.ts';
import { createOrder, toRazorpayAmount, verifyCheckoutSignature, verifyOrderPayment } from './razorpay.ts';
import { finishDeletion } from './accountDeletion.ts';
import { recordPaidPurchase } from './purchasePersistence.ts';
import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode, type PhoneNumber } from 'libphonenumber-js/max';

interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface AuthEnv {
  DB: unknown;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  AUTH_SESSION_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_CHECKOUT_ENABLED?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  AUTH_RATE_GATE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
}

const emailValid = (value: unknown): value is string => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const passwordValid = (value: unknown): value is string => typeof value === 'string' && value.length >= 8 && value.length <= 128;
const billingFieldValid = (value: unknown, maximum: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= maximum && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const billingLineValid = (value: unknown, maximum: number, required = true): value is string => typeof value === 'string' && value.length <= maximum && (!required || value.trim().length > 0) && !/[\u0000-\u001f\u007f]/.test(value);

function billingPhone(country: CountryCode, input: string, mobileCode: string): PhoneNumber | undefined {
  if (!/^\+[\d\s()-]+$/.test(mobileCode)) return undefined;
  const prefix = mobileCode.replace(/[^\d+]/g, '');
  const valid = (phone?: PhoneNumber) => phone?.isValid() && !phone.ext && phone.country === country && phone.number.startsWith(prefix);
  const parsed = parsePhoneNumberFromString(input, { defaultCountry: country, extract: false });
  if (valid(parsed)) return parsed;
  if (!/^[\d\s().-]+$/.test(input)) return undefined;
  const prefixed = parsePhoneNumberFromString(prefix + input.replace(/\D/g, ''), { extract: false });
  return valid(prefixed) ? prefixed : undefined;
}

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
  const known = ['signup', 'login', 'recover', 'resend', 'verify', 'new-password', 'session', 'logout', 'billing-quote', 'billing-details', 'purchases', 'payment-status', 'payment-checkout', 'payment-verify', 'support-ticket', 'profile', 'delete-account'];
  if (!known.includes(action)) return reply({ error: 'API endpoint not found.' }, 404);
  const readOnly = action === 'session' || action === 'billing-details' || action === 'purchases';
  if (request.method !== (readOnly ? 'GET' : 'POST')) return reply({ error: 'Method not allowed.' }, 405);
  if (!readOnly && request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'Invalid request origin.' }, 403);

  let input: Record<string, unknown> = {};
  if (!readOnly && action !== 'logout') {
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
  if (action === 'billing-quote' && (!fields(input, ['plan', 'firstName', 'lastName', 'country', 'phone', 'addressLine1', 'addressLine2', 'city', 'state', 'postalCode']) || (input.plan !== 'gold' && input.plan !== 'platinum') || !billingLineValid(input.firstName, 100) || !billingLineValid(input.lastName, 100) || typeof input.country !== 'string' || !isSupportedCountry(input.country) || typeof input.phone !== 'string' || input.phone.length > 40 || !billingLineValid(input.addressLine1, 200) || !billingLineValid(input.addressLine2, 200, false) || !billingLineValid(input.city, 100) || !billingLineValid(input.state, 100, false) || !billingLineValid(input.postalCode, 32, false))) return reply({ error: 'Enter valid billing details, including your country, phone, address, and city.' }, 400);
  if (action === 'payment-status' && !fields(input, [])) return reply({ error: 'Invalid request.' }, 400);
  if (action === 'payment-checkout' && (!fields(input, ['quoteId']) || typeof input.quoteId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.quoteId))) return reply({ error: 'Invalid payment request.' }, 400);
  if (action === 'payment-verify' && (!fields(input, ['orderId', 'paymentId', 'signature']) || typeof input.orderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(input.orderId) || typeof input.paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(input.paymentId) || typeof input.signature !== 'string' || !/^[a-fA-F0-9]{64}$/.test(input.signature))) return reply({ error: 'Invalid payment verification request.' }, 400);
  if (action === 'support-ticket' && (!fields(input, ['email', 'issue']) || !emailValid(input.email) || !billingFieldValid(input.issue, 2000))) return reply({ error: 'Enter a valid email address and describe your issue (up to 2000 characters).' }, 400);
  if (action === 'profile' && (!fields(input, ['name']) || !billingFieldValid(input.name, 100) || input.name.trim().length < 2)) return reply({ error: 'Enter a valid name between 2 and 100 characters.' }, 400);
  if (action === 'delete-account' && (!fields(input, ['reason']) || typeof input.reason !== 'string' || input.reason.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.reason))) return reply({ error: 'Enter a valid reason of up to 2000 characters.' }, 400);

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
    if (action === 'profile') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to update your profile.' }, 401, [clearSessionCookie('account')]);
      const name = (input.name as string).trim();
      const result = await client.auth.updateUser({ data: { name } });
      if (result.error || result.data.user?.user_metadata.name !== name) return reply({ error: 'Unable to update your profile. Please try again.' }, 502);
      return reply({ name }, 200, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'delete-account') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to delete your account.' }, 401, [clearSessionCookie('account')]);
      if (!env.SUPABASE_SERVICE_ROLE_KEY || !current.user.email) return reply({ error: 'Account deletion is not configured.' }, 503);
      const account = await database(env).prepare('SELECT account_id FROM auth_accounts WHERE user_id = ?').bind(current.user.id).first<{ account_id: string }>();
      if (!account || !/^\d{12}$/.test(account.account_id)) return reply({ error: 'Unable to verify your account.' }, 503);
      const deletedId = `DL-${account.account_id}`;
      const createdAt = Date.now();
      const deletion = await database(env).prepare("INSERT INTO account_deletions (deleted_account_id, user_id, email, reason, state, created_at) SELECT ?, ?, ?, ?, 'pending', ? WHERE NOT EXISTS (SELECT 1 FROM subscription_checkouts WHERE user_id = ? AND state != 'cancelled') ON CONFLICT(user_id) DO UPDATE SET reason = excluded.reason RETURNING deleted_account_id, user_id, email, created_at")
        .bind(deletedId, current.user.id, current.user.email, (input.reason as string).trim(), createdAt, current.user.id).first<{ deleted_account_id: string; user_id: string; email: string; created_at: number }>();
      if (!deletion) return reply({ error: 'An active or pending subscription must be resolved before deleting your account. Please contact support.' }, 409);
      if (!await finishDeletion(env, deletion)) return reply({ error: 'Account deletion is pending. Please contact support if it does not complete.' }, 503);
      return reply({ deleted: true }, 200, [clearSessionCookie('account'), clearSessionCookie('recovery')]);
    }
    if (action === 'billing-quote') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to continue.' }, 401, [clearSessionCookie('account')]);
      if (!emailValid(current.user.email)) return reply({ error: 'Unable to verify your account email.' }, 503);
      const country = input.country as CountryCode;
      const countryRow = await database(env).prepare('SELECT mobile_code, currency_code_3, currency_symbol, final_gold_price, final_platinum_price FROM countries WHERE iso_code_2 = ?').bind(country).first<{ mobile_code: string | null; currency_code_3: string | null; currency_symbol: string | null; final_gold_price: number | null; final_platinum_price: number | null }>();
      if (!countryRow) return reply({ error: 'Pricing is unavailable for the selected country.' }, 503);
      const phone = typeof countryRow.mobile_code === 'string' ? billingPhone(country, input.phone as string, countryRow.mobile_code) : undefined;
      if (!phone) return reply({ error: 'Enter a valid phone number for the selected country.' }, 400);
      const planRow = await database(env).prepare('SELECT id, plan_name, duration_days, plan_details FROM "proplan pricing" WHERE plan_name = ? AND base_country = ?').bind(input.plan === 'gold' ? 'Gold' : 'Platinum', 'US').first<{ id: number; plan_name: string; duration_days: number; plan_details: string | null }>();
      if (!planRow || !Number.isSafeInteger(planRow.id) || !Number.isSafeInteger(planRow.duration_days) || planRow.duration_days <= 0) return reply({ error: 'The selected plan is unavailable.' }, 503);
      const price = input.plan === 'gold' ? countryRow.final_gold_price : countryRow.final_platinum_price;
      let pricing: { currency: string; currencySymbol: string; price: number; formattedPrice: string; amount: number };
      try {
        if (!countryRow.currency_code_3 || !countryRow.currency_symbol?.trim() || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) throw new Error('Invalid country price');
        const currency = countryRow.currency_code_3;
        const minorUnits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
        pricing = {
          currency,
          currencySymbol: countryRow.currency_symbol,
          price,
          formattedPrice: new Intl.NumberFormat('en', { minimumFractionDigits: minorUnits, maximumFractionDigits: minorUnits }).format(price),
          amount: toRazorpayAmount(price, currency),
        };
      }
      catch { return reply({ error: 'Pricing is unavailable for the selected country.' }, 503); }
      const quoteId = crypto.randomUUID();
      const quoteTime = Date.now();
      const planSnapshot = JSON.stringify({ id: planRow.id, name: planRow.plan_name, durationDays: planRow.duration_days, country, currency: pricing.currency, currencySymbol: pricing.currencySymbol, price: pricing.price, details: planRow.plan_details });
      const addressLine1 = (input.addressLine1 as string).trim();
      const addressLine2 = (input.addressLine2 as string).trim();
      const city = (input.city as string).trim();
      const state = (input.state as string).trim();
      const postalCode = (input.postalCode as string).trim();
      const address = [addressLine1, addressLine2, city, state, postalCode, country].filter(Boolean).join(', ');
      const saved = await database(env).prepare("INSERT INTO billing_profiles (user_id, first_name, last_name, address, plan, updated_at, country, phone_e164, address_line1, address_line2, city, state, postal_code, quote_id, quote_currency, quote_price, quote_total, quote_time, quote_plan_id, quote_duration_days, quote_plan_snapshot) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM auth_accounts WHERE user_id = ?) AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE user_id = ? AND state = 'pending') ON CONFLICT(user_id) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, address = excluded.address, plan = excluded.plan, updated_at = excluded.updated_at, country = excluded.country, phone_e164 = excluded.phone_e164, address_line1 = excluded.address_line1, address_line2 = excluded.address_line2, city = excluded.city, state = excluded.state, postal_code = excluded.postal_code, quote_id = excluded.quote_id, quote_currency = excluded.quote_currency, quote_price = excluded.quote_price, quote_total = excluded.quote_total, quote_time = excluded.quote_time, quote_plan_id = excluded.quote_plan_id, quote_duration_days = excluded.quote_duration_days, quote_plan_snapshot = excluded.quote_plan_snapshot RETURNING user_id")
        .bind(current.user.id, (input.firstName as string).trim(), (input.lastName as string).trim(), address, input.plan as string, quoteTime, country, phone.number, addressLine1, addressLine2, city, state, postalCode, quoteId, pricing.currency, pricing.price, pricing.amount, quoteTime, planRow.id, planRow.duration_days, planSnapshot, current.user.id, current.user.id).first<{ user_id: string }>();
      if (!saved) return reply({ error: 'Billing details cannot be saved for this account.' }, 409);
      return reply({ plan: input.plan, planId: planRow.id, durationDays: planRow.duration_days, planSnapshot, ...pricing, quoteId, startDate: new Date().toISOString().slice(0, 10) }, 200, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'billing-details') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to view billing details.' }, 401, [clearSessionCookie('account')]);
      if (!emailValid(current.user.email)) return reply({ error: 'Unable to verify your account email.' }, 503);
      const billing = await database(env).prepare('SELECT first_name, last_name, country, phone_e164, address_line1, address_line2, city, state, postal_code, plan FROM billing_profiles WHERE user_id = ?').bind(current.user.id).first<{ first_name: string; last_name: string; country: string; phone_e164: string; address_line1: string; address_line2: string; city: string; state: string; postal_code: string; plan: string }>();
      return reply({ email: current.user.email ?? '', billing: billing ? { firstName: billing.first_name, lastName: billing.last_name, country: billing.country, phone: billing.phone_e164, addressLine1: billing.address_line1, addressLine2: billing.address_line2, city: billing.city, state: billing.state, postalCode: billing.postal_code, plan: billing.plan } : null }, 200, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'purchases') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to view your purchases.' }, 401, [clearSessionCookie('account')]);
      const rows = await database(env).prepare('SELECT id, plan_id, plan_name, plan_snapshot, amount_paid, currency_code, payment_status, purchase_status, purchased_at, access_starts_at, access_expires_at, refund_amount, refunded_at FROM purchases WHERE user_id = ? ORDER BY purchased_at DESC LIMIT 100').bind(current.user.id).all<{
        id: string; plan_id: number; plan_name: 'Gold' | 'Platinum'; plan_snapshot: string; amount_paid: number; currency_code: string; payment_status: string; purchase_status: string; purchased_at: string; access_starts_at: string; access_expires_at: string; refund_amount: number; refunded_at: string | null;
      }>();
      const now = Date.now();
      const purchases = rows.results.map(purchase => ({
        ...purchase,
        purchase_status: purchase.purchase_status === 'active' && Date.parse(purchase.access_expires_at) <= now ? 'expired' : purchase.purchase_status,
      }));
      return reply({ purchases }, 200, [await sessionCookie(current.session, 'account', secret)]);
    }
    if (action === 'payment-status' || action === 'payment-checkout' || action === 'payment-verify') {
      const current = await restore(client, request, 'account', secret);
      if (!current) return reply({ error: 'Please sign in to check your payment.' }, 401, [clearSessionCookie('account')]);
      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return reply({ error: 'Payment verification is not configured.' }, 503);
      const config = { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET };
      type PurchaseCheckout = { reference: string; user_id: string; plan: 'gold' | 'platinum'; plan_id: number; amount_minor: number; amount_major: number; currency: string; purchase_id: string | null; payment_id: string | null; provider_order_id: string | null; state: string; quote_id: string; duration_days: number; plan_snapshot: string; created_at: number; updated_at: number };
      if (action === 'payment-checkout') {
        if (env.RAZORPAY_CHECKOUT_ENABLED !== 'true' || !env.RAZORPAY_WEBHOOK_SECRET) return reply({ error: 'One-time payments are not available yet.' }, 503);
        const billing = await database(env).prepare('SELECT plan, first_name, last_name, phone_e164, quote_id, quote_currency, quote_price, quote_total, quote_time, quote_plan_id, quote_duration_days, quote_plan_snapshot FROM billing_profiles WHERE user_id = ?').bind(current.user.id).first<{ plan: 'gold' | 'platinum'; first_name: string; last_name: string; phone_e164: string; quote_id: string; quote_currency: string; quote_price: number; quote_total: number; quote_time: number; quote_plan_id: number; quote_duration_days: number; quote_plan_snapshot: string }>();
        if (!billing || (billing.plan !== 'gold' && billing.plan !== 'platinum')) return reply({ error: 'Complete billing details before continuing.' }, 400);
        if (billing.quote_id !== input.quoteId || !/^[A-Z]{3}$/.test(billing.quote_currency) || !Number.isFinite(billing.quote_price) || billing.quote_price <= 0 || !Number.isSafeInteger(billing.quote_total) || billing.quote_total <= 0 || !Number.isSafeInteger(billing.quote_plan_id) || billing.quote_plan_id < 1 || !Number.isSafeInteger(billing.quote_duration_days) || billing.quote_duration_days < 1 || typeof billing.quote_plan_snapshot !== 'string' || !Number.isSafeInteger(billing.quote_time) || billing.quote_time > Date.now() || Date.now() - billing.quote_time > 900000) return reply({ error: 'Your payment summary expired or changed. Please review it again.' }, 409);
        let expectedAmount: number;
        try { expectedAmount = toRazorpayAmount(billing.quote_price, billing.quote_currency); }
        catch { return reply({ error: 'The final price is invalid for this currency.' }, 503); }
        if (expectedAmount !== billing.quote_total) return reply({ error: 'Your payment summary changed. Please review it again.' }, 409);
        let checkout = await database(env).prepare('SELECT reference, user_id, plan, plan_id, amount_minor, amount_major, currency, purchase_id, payment_id, provider_order_id, state, quote_id, duration_days, plan_snapshot, created_at, updated_at FROM purchase_checkouts WHERE user_id = ? AND quote_id = ?').bind(current.user.id, billing.quote_id).first<PurchaseCheckout>();
        if (checkout?.state === 'paid') return reply({ error: 'This payment has already been completed.' }, 409);
        if (checkout?.provider_order_id && (checkout.state === 'created' || checkout.state === 'pending')) {
          return reply({ keyId: config.keyId, orderId: checkout.provider_order_id, name: `${billing.first_name} ${billing.last_name}`, email: current.user.email ?? '', contact: billing.phone_e164 }, 200, [await sessionCookie(current.session, 'account', secret)]);
        }
        const retryCutoff = Date.now() - 60000;
        const reference = crypto.randomUUID();
        const now = Date.now();
        checkout = checkout
          ? await database(env).prepare("UPDATE purchase_checkouts SET reference = ?, plan = ?, plan_id = ?, amount_minor = ?, amount_major = ?, currency = ?, purchase_id = NULL, payment_id = NULL, provider_order_id = NULL, state = 'creating', duration_days = ?, plan_snapshot = ?, created_at = ?, updated_at = ? WHERE user_id = ? AND quote_id = ? AND (state IN ('failed', 'cancelled') OR (state = 'creating' AND updated_at <= ?)) AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE user_id = ? AND state = 'pending') AND EXISTS (SELECT 1 FROM billing_profiles WHERE user_id = ? AND quote_id = ? AND quote_currency = ? AND quote_price = ? AND quote_plan_id = ? AND quote_time >= ?) RETURNING reference, user_id, plan, plan_id, amount_minor, amount_major, currency, purchase_id, payment_id, provider_order_id, state, quote_id, duration_days, plan_snapshot, created_at, updated_at")
            .bind(reference, billing.plan, billing.quote_plan_id, expectedAmount, billing.quote_price, billing.quote_currency, billing.quote_duration_days, billing.quote_plan_snapshot, now, now, current.user.id, billing.quote_id, retryCutoff, current.user.id, current.user.id, billing.quote_id, billing.quote_currency, billing.quote_price, billing.quote_plan_id, now - 900000).first<PurchaseCheckout>()
          : await database(env).prepare("INSERT INTO purchase_checkouts (reference, user_id, plan, plan_id, amount_minor, currency, state, created_at, updated_at, quote_id, amount_major, duration_days, plan_snapshot) SELECT ?, ?, ?, ?, ?, ?, 'creating', ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM account_deletions WHERE user_id = ? AND state = 'pending') AND EXISTS (SELECT 1 FROM billing_profiles WHERE user_id = ? AND quote_id = ? AND quote_currency = ? AND quote_price = ? AND quote_plan_id = ? AND quote_time >= ?) ON CONFLICT(user_id, quote_id) DO NOTHING RETURNING reference, user_id, plan, plan_id, amount_minor, amount_major, currency, purchase_id, payment_id, provider_order_id, state, quote_id, duration_days, plan_snapshot, created_at, updated_at")
            .bind(reference, current.user.id, billing.plan, billing.quote_plan_id, expectedAmount, billing.quote_currency, now, now, billing.quote_id, billing.quote_price, billing.quote_duration_days, billing.quote_plan_snapshot, current.user.id, current.user.id, billing.quote_id, billing.quote_currency, billing.quote_price, billing.quote_plan_id, now - 900000).first<PurchaseCheckout>();
        if (!checkout) return reply({ error: 'A payment request is already being prepared. Please check again shortly.' }, 409);
        try {
          const orderId = await createOrder(config, expectedAmount, billing.quote_currency, reference, billing.plan);
          const saved = await database(env).prepare("UPDATE purchase_checkouts SET provider_order_id = ?, state = 'created', updated_at = ? WHERE reference = ? AND state = 'creating' RETURNING reference, user_id, plan, plan_id, amount_minor, amount_major, currency, purchase_id, payment_id, provider_order_id, state, quote_id, duration_days, plan_snapshot, created_at, updated_at").bind(orderId, Date.now(), reference).first<PurchaseCheckout>();
          if (!saved) throw new Error('Unable to persist payment order');
          checkout = saved;
        } catch {
          await database(env).prepare("UPDATE purchase_checkouts SET state = 'failed', updated_at = ? WHERE reference = ? AND state = 'creating'").bind(Date.now(), reference).run();
          return reply({ error: 'Unable to start payment. Please try again.' }, 503);
        }
        return reply({ keyId: config.keyId, orderId: checkout.provider_order_id, name: `${billing.first_name} ${billing.last_name}`, email: current.user.email ?? '', contact: billing.phone_e164 }, 200, [await sessionCookie(current.session, 'account', secret)]);
      }
      const checkout = action === 'payment-verify'
        ? await database(env).prepare('SELECT reference, user_id, plan, plan_id, amount_minor, amount_major, currency, purchase_id, payment_id, provider_order_id, state, quote_id, duration_days, plan_snapshot, created_at, updated_at FROM purchase_checkouts WHERE user_id = ? AND provider_order_id = ?').bind(current.user.id, input.orderId as string).first<PurchaseCheckout>()
        : await database(env).prepare('SELECT reference, user_id, plan, plan_id, amount_minor, amount_major, currency, purchase_id, payment_id, provider_order_id, state, quote_id, duration_days, plan_snapshot, created_at, updated_at FROM purchase_checkouts WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').bind(current.user.id).first<PurchaseCheckout>();
      if (!checkout) return reply({ error: 'No verifiable payment was found. Please start checkout again.' }, 404);
      if (!checkout.provider_order_id) return reply({ status: checkout.state === 'failed' || checkout.state === 'cancelled' ? checkout.state : 'pending' }, 200, [await sessionCookie(current.session, 'account', secret)]);
      if (action === 'payment-verify' && !await verifyCheckoutSignature(config, checkout.provider_order_id, input.paymentId as string, input.signature as string)) return reply({ error: 'Payment signature could not be verified.' }, 400);
      const result = await verifyOrderPayment(config, checkout.provider_order_id, checkout.amount_minor, checkout.currency, action === 'payment-verify' ? input.paymentId as string : checkout.payment_id ?? undefined);
      if (result.status === 'success') {
        const planName = checkout.plan === 'gold' ? 'Gold' : 'Platinum';
        await recordPaidPurchase(database(env), { reference: checkout.reference, userId: current.user.id, planId: checkout.plan_id, planName, planSnapshot: checkout.plan_snapshot, price: checkout.amount_major, currency: checkout.currency, durationDays: checkout.duration_days, paymentId: result.paymentId, orderId: checkout.provider_order_id, paymentSignature: action === 'payment-verify' ? input.signature as string : null, purchasedAt: result.purchasedAt });
        return reply({ status: 'success', plan: checkout.plan, startDate: result.startDate }, 200, [await sessionCookie(current.session, 'account', secret)]);
      }
      await database(env).prepare('UPDATE purchase_checkouts SET state = ?, updated_at = ? WHERE reference = ?').bind(result.status, Date.now(), checkout.reference).run();
      return reply({ status: result.status }, 200, [await sessionCookie(current.session, 'account', secret)]);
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
    if (current) {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) return reply({ error: 'Unable to sign out. Please try again.' }, 502);
    }
    return reply({ message: 'Signed out.' }, 200, [clearSessionCookie('account'), clearSessionCookie('recovery')]);
  } catch {
    return reply({ error: 'Account service is unavailable.' }, 503);
  }
}