import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parsePaymentStatus } from './paymentStatus.ts';

test('confirmed payments require a known plan and valid start date', () => {
  assert.deepEqual(parsePaymentStatus({ status: 'success', plan: 'gold', startDate: '2026-12-02' }), { status: 'success', plan: 'gold', startDate: '2026-12-02' });
  assert.deepEqual(parsePaymentStatus({ status: 'success', plan: 'platinum', startDate: '2026-02-31' }), { status: 'unverified' });
  assert.deepEqual(parsePaymentStatus({ status: 'success', plan: 'unknown', startDate: '2026-12-02' }), { status: 'unverified' });
  assert.deepEqual(parsePaymentStatus({ status: 'success' }), { status: 'unverified' });
  assert.deepEqual(parsePaymentStatus(null), { status: 'unverified' });
  assert.deepEqual(parsePaymentStatus({ status: 'cancelled' }), { status: 'cancelled' });
});