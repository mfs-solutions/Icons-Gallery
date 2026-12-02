import Decimal from 'decimal.js';

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
}

type RazorpayOrder = {
  id: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  status: string;
  receipt: string | null;
};

type RazorpayPayment = {
  id: string;
  order_id: string;
  created_at: number;
  amount: number;
  amount_refunded: number;
  currency: string;
  status: string;
  captured: boolean;
};

export type VerifiedPayment = { status: 'success'; startDate: string; purchasedAt: string; paymentId: string } | { status: 'pending' | 'failed' };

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

export function toRazorpayAmount(price: number, currency: string): number {
  if (!Number.isFinite(price) || price <= 0 || !/^[A-Z]{3}$/.test(currency)) throw new Error('Invalid final price');
  const minorUnits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  if (minorUnits === undefined) throw new Error('Currency precision is unavailable');
  const amount = new Decimal(price).mul(new Decimal(10).pow(minorUnits));
  if (!amount.isInteger() || !amount.isPositive() || !Number.isSafeInteger(amount.toNumber())) throw new Error('Final price cannot be represented in the selected currency');
  return amount.toNumber();
}

export async function createOrder(config: RazorpayConfig, amount: number, currency: string, reference: string, plan: 'gold' | 'platinum'): Promise<string> {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(currency) || !/^[0-9a-f-]{36}$/.test(reference)) throw new Error('Invalid Razorpay order request');
  const order = await request<RazorpayOrder>(config, 'orders', { method: 'POST', body: { amount, currency, receipt: reference, notes: { plan, reference } } });
  if (!/^order_[A-Za-z0-9]+$/.test(order.id) || order.amount !== amount || order.currency !== currency || order.status !== 'created' || order.receipt !== reference) throw new Error('Invalid Razorpay order response');
  return order.id;
}

export async function verifyCheckoutSignature(config: RazorpayConfig, orderId: string, paymentId: string, signature: string): Promise<boolean> {
  if (!config.keySecret || !/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(config.keySecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(`${orderId}|${paymentId}`));
}

export async function verifyWebhookSignature(secret: string, body: Uint8Array, signature: string): Promise<boolean> {
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, bytes, body as BufferSource);
}

export async function verifyOrderPayment(config: RazorpayConfig, orderId: string, expectedAmount: number, expectedCurrency: string, paymentId?: string): Promise<VerifiedPayment> {
  if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !Number.isSafeInteger(expectedAmount) || expectedAmount <= 0 || !/^[A-Z]{3}$/.test(expectedCurrency)) throw new Error('Invalid order reference');
  const order = await request<RazorpayOrder>(config, `orders/${encodeURIComponent(orderId)}`);
  if (order.id !== orderId || order.amount !== expectedAmount || order.currency !== expectedCurrency) throw new Error('Order does not match');
  if (order.status !== 'paid' || order.amount_paid !== expectedAmount || order.amount_due !== 0) return { status: 'pending' };
  let verifiedPaymentId = paymentId;
  if (!verifiedPaymentId) {
    const payments = await request<{ items?: RazorpayPayment[] }>(config, `orders/${encodeURIComponent(orderId)}/payments`);
    if (!Array.isArray(payments.items)) throw new Error('Invalid order payment response');
    verifiedPaymentId = payments.items.find(payment => payment.order_id === orderId && payment.status === 'captured' && payment.captured && payment.amount === expectedAmount && payment.currency === expectedCurrency)?.id;
  }
  if (!verifiedPaymentId || !/^pay_[A-Za-z0-9]+$/.test(verifiedPaymentId)) return { status: 'pending' };
  const payment = await request<RazorpayPayment>(config, `payments/${encodeURIComponent(verifiedPaymentId)}`);
  if (payment.id !== verifiedPaymentId || payment.order_id !== orderId || payment.amount !== expectedAmount || payment.currency !== expectedCurrency || payment.status !== 'captured' || !payment.captured || payment.amount_refunded !== 0 || !Number.isSafeInteger(payment.created_at) || payment.created_at < 1) return { status: 'failed' };
  const date = new Date(payment.created_at * 1000);
  if (Number.isNaN(date.getTime())) return { status: 'pending' };
  return { status: 'success', startDate: date.toISOString().slice(0, 10), purchasedAt: date.toISOString(), paymentId: payment.id };
}