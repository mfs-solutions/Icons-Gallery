import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { createOrder, toRazorpayAmount, verifyCheckoutSignature, verifyOrderPayment, verifyWebhookSignature } from './razorpay.ts';

const config = { keyId: 'key-id', keySecret: 'test-secret' };

test('checkout signatures are bound to the server order and payment', async () => {
  const signature = createHmac('sha256', config.keySecret).update('order_123|pay_123').digest('hex');
  assert.equal(await verifyCheckoutSignature(config, 'order_123', 'pay_123', signature), true);
  assert.equal(await verifyCheckoutSignature(config, 'order_456', 'pay_123', signature), false);
  assert.equal(await verifyCheckoutSignature(config, 'sub_123', 'pay_123', 'bad'), false);
});

test('webhook signatures use the exact raw body', async () => {
  const body = new TextEncoder().encode('{"event":"payment.captured"}');
  const signature = createHmac('sha256', 'webhook-secret').update(body).digest('hex');
  assert.equal(await verifyWebhookSignature('webhook-secret', body, signature), true);
  assert.equal(await verifyWebhookSignature('webhook-secret', new TextEncoder().encode('{ "event":"payment.captured"}'), signature), false);
  assert.equal(await verifyWebhookSignature('wrong-secret', body, signature), false);
});

test('final country prices map exactly to Razorpay minor units', () => {
  assert.equal(toRazorpayAmount(5.3, 'USD'), 530);
  assert.equal(toRazorpayAmount(491.19, 'INR'), 49119);
  assert.equal(toRazorpayAmount(465, 'JPY'), 465);
  assert.throws(() => toRazorpayAmount(5.301, 'USD'));
  assert.throws(() => toRazorpayAmount(5, 'X'));
});

test('one-time order verification requires a fully paid order and captured payment', async () => {
  const original = globalThis.fetch;
  let orderBody: Record<string, unknown> | undefined;
  let orderStatus = 'paid';
  globalThis.fetch = async (input, init) => {
    assert.equal(new Headers(init?.headers).get('Authorization'), `Basic ${btoa('key-id:test-secret')}`);
    const url = String(input);
    if (url.endsWith('/orders') && init?.method === 'POST') {
      orderBody = JSON.parse(String(init.body));
      return Response.json({ id: 'order_123', amount: 530, amount_paid: 0, amount_due: 530, currency: 'USD', status: 'created', receipt: '123e4567-e89b-42d3-a456-426614174000' });
    }
    if (url.endsWith('/orders/order_123')) return Response.json({ id: 'order_123', amount: 530, amount_paid: orderStatus === 'paid' ? 530 : 0, amount_due: orderStatus === 'paid' ? 0 : 530, currency: 'USD', status: orderStatus, receipt: '123e4567-e89b-42d3-a456-426614174000' });
    if (url.endsWith('/payments/pay_123')) return Response.json({ id: 'pay_123', order_id: 'order_123', created_at: 1796169600, amount: 530, amount_refunded: 0, currency: 'USD', status: 'captured', captured: true });
    throw new Error('Unexpected provider request');
  };
  try {
    const receipt = '123e4567-e89b-42d3-a456-426614174000';
    assert.equal(await createOrder(config, 530, 'USD', receipt, 'gold'), 'order_123');
    assert.deepEqual(orderBody, { amount: 530, currency: 'USD', receipt, notes: { plan: 'gold', reference: receipt } });
    assert.deepEqual(await verifyOrderPayment(config, 'order_123', 530, 'USD', 'pay_123'), { status: 'success', startDate: '2026-12-02', paymentId: 'pay_123' });
    orderStatus = 'created';
    assert.deepEqual(await verifyOrderPayment(config, 'order_123', 530, 'USD', 'pay_123'), { status: 'pending' });
    await assert.rejects(createOrder(config, 530, 'USD', 'bad-reference', 'gold'));
  } finally { globalThis.fetch = original; }
});