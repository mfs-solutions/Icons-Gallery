export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
}

type Subscription = {
  id: string;
  plan_id: string;
  status: string;
  start_at: number | null;
};

type Invoice = {
  id: string;
  subscription_id: string;
  payment_id: string | null;
  status: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
};

export type VerifiedPayment = { status: 'success'; startDate: string; paymentId: string } | { status: 'pending' | 'cancelled' | 'failed' };

async function request<T>(config: RazorpayConfig, path: string, options?: { method: 'POST'; body: object }): Promise<T> {
  if (!config.keyId || !config.keySecret) throw new Error('Razorpay is not configured');
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: options?.method ?? 'GET',
    headers: { Authorization: `Basic ${btoa(`${config.keyId}:${config.keySecret}`)}`, 'Content-Type': 'application/json' },
    ...(options ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Razorpay request failed');
  return response.json() as Promise<T>;
}

export async function verifyPlan(config: RazorpayConfig, planId: string, expectedAmount: number, expectedCurrency = 'USD'): Promise<void> {
  if (!/^plan_[A-Za-z0-9]+$/.test(planId)) throw new Error('Invalid Razorpay plan');
  const plan = await request<{ id: string; period: string; interval: number; item?: { amount: number; currency: string } }>(config, `plans/${planId}`);
  if (plan.id !== planId || plan.period !== 'monthly' || plan.interval !== 1 || plan.item?.currency !== expectedCurrency || plan.item.amount !== expectedAmount) throw new Error('Razorpay plan does not match the quoted amount');
}

export async function createSubscription(config: RazorpayConfig, planId: string, reference: string): Promise<string> {
  if (!/^plan_[A-Za-z0-9]+$/.test(planId) || !/^[0-9a-f-]{36}$/.test(reference)) throw new Error('Invalid subscription request');
  const subscription = await request<Subscription>(config, 'subscriptions', { method: 'POST', body: { plan_id: planId, total_count: 120, quantity: 1, customer_notify: true, notes: { reference } } });
  if (!/^sub_[A-Za-z0-9]+$/.test(subscription.id) || subscription.plan_id !== planId || subscription.status !== 'created') throw new Error('Invalid Razorpay subscription response');
  return subscription.id;
}

export async function verifyCheckoutSignature(config: RazorpayConfig, subscriptionId: string, paymentId: string, signature: string): Promise<boolean> {
  if (!config.keySecret || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(config.keySecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(`${paymentId}|${subscriptionId}`));
}

export async function verifyWebhookSignature(secret: string, body: Uint8Array, signature: string): Promise<boolean> {
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, bytes, body as BufferSource);
}

export async function verifySubscriptionPayment(config: RazorpayConfig, subscriptionId: string, planId: string, expectedAmount: number, expectedCurrency = 'USD'): Promise<VerifiedPayment> {
  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId) || !/^plan_[A-Za-z0-9]+$/.test(planId)) throw new Error('Invalid subscription reference');
  const subscription = await request<Subscription>(config, `subscriptions/${subscriptionId}`);
  if (subscription.id !== subscriptionId || subscription.plan_id !== planId) throw new Error('Subscription does not match');
  if (subscription.status === 'cancelled' || subscription.status === 'expired') return { status: 'cancelled' };
  if (subscription.status === 'halted') return { status: 'failed' };
  if (subscription.status !== 'active') return { status: 'pending' };
  const invoices = await request<{ items?: Invoice[] }>(config, `invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=100`);
  if (!Array.isArray(invoices.items)) throw new Error('Invalid invoice response');
  const invoice = invoices.items.find(item => item.subscription_id === subscriptionId && item.status === 'paid' && item.amount === expectedAmount && item.amount_paid === expectedAmount && item.amount_due === 0 && item.currency === expectedCurrency && typeof item.payment_id === 'string' && /^pay_[A-Za-z0-9]+$/.test(item.payment_id));
  if (!invoice?.payment_id) return { status: 'pending' };
  const payment = await request<{ id: string; invoice_id: string; amount: number; amount_refunded: number; currency: string; status: string; captured: boolean }>(config, `payments/${invoice.payment_id}`);
  if (payment.id !== invoice.payment_id || payment.invoice_id !== invoice.id || payment.amount !== expectedAmount || payment.currency !== expectedCurrency || payment.status !== 'captured' || !payment.captured || payment.amount_refunded !== 0) return { status: 'pending' };
  if (!Number.isSafeInteger(subscription.start_at) || !subscription.start_at || subscription.start_at < 1) return { status: 'pending' };
  const date = new Date(subscription.start_at * 1000);
  if (Number.isNaN(date.getTime())) return { status: 'pending' };
  return { status: 'success', startDate: date.toISOString().slice(0, 10), paymentId: payment.id };
}