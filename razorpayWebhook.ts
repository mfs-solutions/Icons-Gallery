import { verifySubscriptionPayment, verifyWebhookSignature } from './razorpay.ts';

interface Statement {
  bind(...values: (string | number)[]): Statement;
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
  let event: { event?: unknown; payload?: { subscription?: { entity?: { id?: unknown } } } };
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return new Response(null, { status: 400 });
    event = parsed;
  } catch { return new Response(null, { status: 400 }); }
  if (typeof event.event !== 'string' || !event.event.startsWith('subscription.')) return new Response(null, { status: 204 });
  const subscriptionId = event.payload?.subscription?.entity?.id;
  if (typeof subscriptionId !== 'string' || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return new Response(null, { status: 400 });
  const db = env.DB as { prepare(query: string): Statement };
  try {
    if (await db.prepare('SELECT event_id FROM razorpay_webhook_events WHERE event_id = ?').bind(eventId).first()) return new Response(null, { status: 204 });
    const checkout = await db.prepare('SELECT user_id, plan_id, amount, currency FROM subscription_checkouts WHERE subscription_id = ?').bind(subscriptionId).first<{ user_id: string; plan_id: string; amount: number; currency: string }>();
    if (!checkout) return new Response(null, { status: 204 });
    const result = await verifySubscriptionPayment({ keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET }, subscriptionId, checkout.plan_id, checkout.amount, checkout.currency);
    if (result.status === 'success') {
      await db.prepare("UPDATE subscription_checkouts SET state = 'active', payment_id = ?, start_date = ?, updated_at = ? WHERE subscription_id = ?").bind(result.paymentId, result.startDate, Date.now(), subscriptionId).run();
    } else {
      await db.prepare('UPDATE subscription_checkouts SET state = ?, updated_at = ? WHERE subscription_id = ?').bind(result.status, Date.now(), subscriptionId).run();
    }
    await db.prepare('INSERT INTO razorpay_webhook_events (event_id, received_at) VALUES (?, ?) ON CONFLICT(event_id) DO NOTHING').bind(eventId, Date.now()).run();
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}