import Decimal from 'decimal.js';

export type CountryPricing = {
  exchange_rate: number;
  platform_charge: number;
  currency_code_3: string;
  currency_symbol: string;
};

export function calculateBillingPrice(usdCents: number, pricing: CountryPricing) {
  if (!Number.isSafeInteger(usdCents) || usdCents <= 0 || !Number.isFinite(pricing.exchange_rate) || pricing.exchange_rate <= 0 || !Number.isFinite(pricing.platform_charge) || pricing.platform_charge < 0 || pricing.platform_charge > 100 || !/^[A-Z]{3}$/.test(pricing.currency_code_3) || typeof pricing.currency_symbol !== 'string' || !pricing.currency_symbol.trim() || pricing.currency_symbol.length > 16) throw new Error('Invalid country pricing');
  const minorUnits = new Intl.NumberFormat('en', { style: 'currency', currency: pricing.currency_code_3 }).resolvedOptions().maximumFractionDigits;
  if (minorUnits === undefined) throw new Error('Currency precision is unavailable');
  const scale = new Decimal(10).pow(minorUnits);
  const amount = new Decimal(usdCents).div(100).mul(pricing.exchange_rate).mul(scale).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  const platformCharge = new Decimal(amount).mul(pricing.platform_charge).div(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  const total = amount + platformCharge;
  if (![amount, platformCharge, total].every(Number.isSafeInteger) || amount <= 0) throw new Error('Country price is out of range');
  return { currency: pricing.currency_code_3, currencySymbol: pricing.currency_symbol, minorUnits, exchangeRate: pricing.exchange_rate, platformPercent: pricing.platform_charge, usdCents, amount, platformCharge, total };
}