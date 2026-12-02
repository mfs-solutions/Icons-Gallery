import { verifyOrderPayment, verifyWebhookSignature } from './razorpay.ts';
import { recordPaidPurchase } from './purchasePersistence.ts';

interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface WebhookEnv {
  DB: unknown;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
}

export async function handleRazorpayWebhook(request: Request, env: WebhookEnv): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) return new Response(null, { status: 503 });
  const eventId = request.headers.get('x-razorpay-event-id');
  const signature = request.headers.get('x-razorpay-signature') ?? '';
  if (!eventId || eventId.length > 200 || !/^[A-Za-z0-9_-]+$/.test(eventId)) return new Response(null, { status: 400 });
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  if (reader) {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 65536) { await reader.cancel(); return new Response(null, { status: 413 }); }
      chunks.push(chunk.value);
    }
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  if (!await verifyWebhookSignature(env.RAZORPAY_WEBHOOK_SECRET, body, signature)) return new Response(null, { status: 401 });
  let event: {
    event?: unknown;
    payload?: {
      payment?: { entity?: { id?: unknown; order_id?: unknown } };
      order?: { entity?: { id?: unknown } };
    };
  };
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return new Response(null, { status: 400 });
    event = parsed;
  } catch { return new Response(null, { status: 400 }); }
  if (event.event !== 'payment.captured' && event.event !== 'order.paid') return new Response(null, { status: 204 });
  const paymentId = event.payload?.payment?.entity?.id;
  const orderId = event.payload?.payment?.entity?.order_id ?? event.payload?.order?.entity?.id;
  if (typeof orderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(orderId) || (paymentId !== undefined && (typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId)))) return new Response(null, { status: 400 });
  const db = env.DB as { prepare(query: string): Statement };
  try {
    if (await db.prepare('SELECT event_id FROM razorpay_webhook_events WHERE event_id = ?').bind(eventId).first()) return new Response(null, { status: 204 });
    const checkout = await db.prepare('SELECT reference, user_id, plan, plan_id, amount_minor, amount_major, currency, duration_days, plan_snapshot FROM purchase_checkouts WHERE provider_order_id = ?').bind(orderId).first<{ reference: string; user_id: string; plan: 'gold' | 'platinum'; plan_id: number; amount_minor: number; amount_major: number; currency: string; duration_days: number; plan_snapshot: string }>();
    if (!checkout) return new Response(null, { status: 204 });
    const result = await verifyOrderPayment({ keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET }, orderId, checkout.amount_minor, checkout.currency, typeof paymentId === 'string' ? paymentId : undefined);
    if (result.status === 'pending') return new Response(null, { status: 503 });
    if (result.status === 'success') {
      await recordPaidPurchase(db, { reference: checkout.reference, userId: checkout.user_id, planId: checkout.plan_id, planName: checkout.plan === 'gold' ? 'Gold' : 'Platinum', planSnapshot: checkout.plan_snapshot, price: checkout.amount_major, currency: checkout.currency, durationDays: checkout.duration_days, paymentId: result.paymentId, orderId, paymentSignature: null, purchasedAt: result.purchasedAt });
    } else {
      await db.prepare("UPDATE purchase_checkouts SET state = 'failed', updated_at = ? WHERE reference = ?").bind(Date.now(), checkout.reference).run();
    }
    await db.prepare('INSERT INTO razorpay_webhook_events (event_id, received_at) VALUES (?, ?) ON CONFLICT(event_id) DO NOTHING').bind(eventId, Date.now()).run();
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}