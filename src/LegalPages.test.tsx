import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import LegalPages from './LegalPages.tsx';

test('legal pages link to all policies and show the supplied business contacts', () => {
  for (const view of ['privacy-policy', 'terms-and-conditions', 'refund-policy'] as const) {
    const html = renderToStaticMarkup(<LegalPages view={view} navigate={() => {}} />);
    for (const path of ['/privacy-policy', '/terms-and-conditions', '/refund-policy']) assert.ok(html.includes(`href="${path}"`));
    assert.ok(html.includes('support@agtrenz.com'));
    assert.ok(html.includes('+91 9746109569'));
    assert.ok(html.includes('Mattannur, Kannur, Kerala, India 670702'));
  }
});

test('refund policy states the agreed windows and payment basis', () => {
  const html = renderToStaticMarkup(<LegalPages view="refund-policy" navigate={() => {}} />);
  for (const term of ['Within 12 hours', '100%', 'After 12 hours, up to 15 days', '55% (45% deduction)', 'After 15 days, up to 20 days', '25% (75% deduction)', 'After 20 days', 'No refund', 'including tax', 'two working days', 'not from later monthly renewals']) assert.ok(html.includes(term), term);
});