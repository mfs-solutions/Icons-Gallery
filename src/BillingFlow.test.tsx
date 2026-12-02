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

test('payment summary displays only the country final price', () => {
  const html = renderToStaticMarkup(<PaymentSummary quote={{ plan: 'gold', currency: 'INR', currencySymbol: '₹', price: 491.19, formattedPrice: '491.19', quoteId: 'quote', startDate: '2026-12-02' }} />);
  for (const value of ['₹491.19', 'INR', 'One-time payment', 'Due now']) assert.ok(html.includes(value), value);
  for (const value of ['Exchange rate', 'Platform charge', 'Converted plan amount', '$']) assert.equal(html.includes(value), false, value);
});