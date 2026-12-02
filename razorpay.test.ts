import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { verifyCheckoutSignature, verifyPlan, verifySubscriptionPayment, verifyWebhookSignature } from './razorpay.ts';

const config = { keyId: 'key-id', keySecret: 'test-secret' };

test('checkout signatures are bound to the server subscription and payment', async () => {
  const signature = createHmac('sha256', config.keySecret).update('pay_123|sub_123').digest('hex');
  assert.equal(await verifyCheckoutSignature(config, 'sub_123', 'pay_123', signature), true);
  assert.equal(await verifyCheckoutSignature(config, 'sub_456', 'pay_123', signature), false);
  assert.equal(await verifyCheckoutSignature(config, 'sub_123', 'pay_123', 'bad'), false);
});

test('webhook signatures use the exact raw body', async () => {
  const body = new TextEncoder().encode('{"event":"subscription.charged"}');
  const signature = createHmac('sha256', 'webhook-secret').update(body).digest('hex');
  assert.equal(await verifyWebhookSignature('webhook-secret', body, signature), true);
  assert.equal(await verifyWebhookSignature('webhook-secret', new TextEncoder().encode('{ "event":"subscription.charged"}'), signature), false);
  assert.equal(await verifyWebhookSignature('wrong-secret', body, signature), false);
});

test('subscription success requires the correct plan and captured, fully paid invoice', async () => {
  const original = globalThis.fetch;
  let captured = true;
  let amount = 354;
  globalThis.fetch = async (input, init) => {
    assert.equal(new Headers(init?.headers).get('Authorization'), `Basic ${btoa('key-id:test-secret')}`);
    const url = String(input);
    if (url.endsWith('/plans/plan_123')) return Response.json({ id: 'plan_123', period: 'monthly', interval: 1, item: { amount, currency: 'USD' } });
    if (url.endsWith('/subscriptions/sub_123')) return Response.json({ id: 'sub_123', plan_id: 'plan_123', status: 'active', start_at: 1796169600 });
    if (url.includes('/invoices?')) return Response.json({ items: [{ id: 'inv_123', subscription_id: 'sub_123', payment_id: 'pay_123', status: 'paid', amount: 354, amount_paid: 354, amount_due: 0, currency: 'USD' }] });
    if (url.endsWith('/payments/pay_123')) return Response.json({ id: 'pay_123', invoice_id: 'inv_123', amount: 354, amount_refunded: 0, currency: 'USD', status: captured ? 'captured' : 'authorized', captured });
    throw new Error('Unexpected provider request');
  };
  try {
    await verifyPlan(config, 'plan_123', 354);
    assert.deepEqual(await verifySubscriptionPayment(config, 'sub_123', 'plan_123', 354), { status: 'success', startDate: '2026-12-02', paymentId: 'pay_123' });
    captured = false;
    assert.deepEqual(await verifySubscriptionPayment(config, 'sub_123', 'plan_123', 354), { status: 'pending' });
    amount = 300;
    await assert.rejects(verifyPlan(config, 'plan_123', 354));
  } finally { globalThis.fetch = original; }
});