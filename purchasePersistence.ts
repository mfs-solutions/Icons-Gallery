interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface PurchaseDatabase {
  prepare(query: string): Statement;
}

export interface PaidPurchaseInput {
  reference: string;
  userId: string;
  planId: number;
  planName: 'Gold' | 'Platinum';
  planSnapshot: string;
  price: number;
  currency: string;
  durationDays: number;
  paymentId: string;
  orderId: string;
  paymentSignature: string | null;
  purchasedAt: string;
}

export async function recordPaidPurchase(db: PurchaseDatabase, input: PaidPurchaseInput): Promise<string> {
  const purchasedAt = new Date(input.purchasedAt);
  if (!Number.isFinite(purchasedAt.getTime()) || !Number.isSafeInteger(input.planId) || input.planId < 1 || !Number.isFinite(input.price) || input.price <= 0 || !Number.isSafeInteger(input.durationDays) || input.durationDays < 1 || !/^[A-Z]{3}$/.test(input.currency)) throw new Error('Invalid purchase record');
  const accessStartsAt = purchasedAt.toISOString();
  const accessExpiresAt = new Date(purchasedAt.getTime() + input.durationDays * 86400000).toISOString();
  const purchaseId = crypto.randomUUID();
  await db.prepare(`INSERT INTO purchases (
    id, user_id, plan_id, plan_name, plan_snapshot, amount_paid, currency_code,
    payment_provider, payment_id, provider_order_id, payment_signature,
    transaction_reference, payment_status, purchase_status, purchased_at,
    access_starts_at, access_expires_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Razorpay', ?, ?, ?, ?, 'paid', 'active', ?, ?, ?)
  ON CONFLICT(payment_id) DO NOTHING`).bind(
    purchaseId, input.userId, input.planId, input.planName, input.planSnapshot,
    input.price, input.currency, input.paymentId, input.orderId,
    input.paymentSignature, input.reference, accessStartsAt, accessStartsAt, accessExpiresAt,
  ).run();
  const purchase = await db.prepare('SELECT id, user_id, provider_order_id, payment_status FROM purchases WHERE payment_id = ?').bind(input.paymentId).first<{ id: string; user_id: string; provider_order_id: string; payment_status: string }>();
  if (!purchase || purchase.user_id !== input.userId || purchase.provider_order_id !== input.orderId || purchase.payment_status !== 'paid') throw new Error('Payment is already associated with a different purchase');
  await db.prepare("UPDATE purchase_checkouts SET state = 'paid', purchase_id = ?, payment_id = ?, updated_at = ? WHERE reference = ? AND user_id = ? AND provider_order_id = ? AND state IN ('created', 'pending', 'paid')").bind(purchase.id, input.paymentId, Date.now(), input.reference, input.userId, input.orderId).run();
  return purchase.id;
}
