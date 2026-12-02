import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import BillingFlow, { PaymentSummary } from './BillingFlow.tsx';

test('billing form contains the requested contact and address fields', () => {
  const html = renderToStaticMarkup(<BillingFlow view="billing" plan="gold" navigate={() => {}} onPlans={() => {}} onSignIn={() => {}} onPaymentReturn={() => {}} />);
  for (const id of ['billing-first-name', 'billing-last-name', 'billing-country', 'billing-phone', 'billing-email', 'billing-address-line1', 'billing-address-line2', 'billing-city', 'billing-state', 'billing-postal']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /id="billing-email"[^>]*readOnly=""/);
  assert.ok(html.includes('Loading countries...'));
  assert.ok(html.includes('Country calling code'));
});

test('payment summary displays the backend conversion and platform charge', () => {
  const html = renderToStaticMarkup(<PaymentSummary quote={{ plan: 'gold', currency: 'INR', currencySymbol: '₹', minorUnits: 2, exchangeRate: 92.98, platformPercent: 3, usdCents: 500, amount: 46490, platformCharge: 1395, total: 47885, quoteId: 'quote', startDate: '2026-12-02' }} />);
  for (const value of ['$5.00', '₹92.98', '₹464.90', '₹13.95', '₹478.85', 'Platform charge', 'INR']) assert.ok(html.includes(value), value);
  assert.equal(html.includes('Tax'), false);
});