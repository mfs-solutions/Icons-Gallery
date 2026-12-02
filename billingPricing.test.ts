import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { calculateBillingPrice } from './billingPricing.ts';

test('country prices use exact decimal conversion and round to currency minor units', () => {
  const india = calculateBillingPrice(500, { exchange_rate: 92.98, platform_charge: 3, currency_code_3: 'INR', currency_symbol: '₹' });
  assert.equal(india.amount, 46490);
  assert.equal(india.platformCharge, 1395);
  assert.equal(india.total, 47885);
  const actualRate = calculateBillingPrice(300, { exchange_rate: 92.5984, platform_charge: 3, currency_code_3: 'INR', currency_symbol: '₹' });
  assert.deepEqual({ amount: actualRate.amount, platformCharge: actualRate.platformCharge, total: actualRate.total }, { amount: 27780, platformCharge: 833, total: 28613 });
  const japan = calculateBillingPrice(300, { exchange_rate: 150.25, platform_charge: 3, currency_code_3: 'JPY', currency_symbol: '¥' });
  assert.equal(japan.minorUnits, 0);
  assert.equal(japan.total, 465);
});

test('missing or unsafe country pricing is rejected', () => {
  const valid = { exchange_rate: 1, platform_charge: 3, currency_code_3: 'USD', currency_symbol: '$' };
  assert.throws(() => calculateBillingPrice(300, { ...valid, exchange_rate: 0 }));
  assert.throws(() => calculateBillingPrice(300, { ...valid, platform_charge: NaN }));
  assert.throws(() => calculateBillingPrice(300, { ...valid, currency_code_3: '' }));
  assert.throws(() => calculateBillingPrice(300, { ...valid, currency_symbol: '' }));
});