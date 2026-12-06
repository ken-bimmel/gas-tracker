import { STATE_CODES } from './constants';
import type { PurchaseInput } from './types';

/** Parse a user-typed decimal with at most `maxDecimals` places. Null if empty/invalid. */
export function parseDecimal(text: string, maxDecimals: number): number | null {
  const t = text.trim().replace(/^\$/, '').replace(/,/g, '');
  if (t === '') return null;
  const re = new RegExp(`^\\d*\\.?\\d{0,${maxDecimals}}$`);
  if (!re.test(t) || t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Validate a fully-typed purchase; returns human-readable problems. */
export function validatePurchase(p: PurchaseInput): string[] {
  const errs: string[] = [];
  if (!p.carId) errs.push('A car is required.');
  if (!Number.isFinite(Date.parse(p.purchasedAt))) errs.push('Date and time are invalid.');
  if (!(p.gallons > 0)) errs.push('Gallons must be greater than 0.');
  if (!(p.pricePerGallon >= 0)) errs.push('Price per gallon must be 0 or more.');
  if (!(p.discountPerGallon >= 0)) errs.push('Discount per gallon must be 0 or more.');
  if (p.discountPerGallon > p.pricePerGallon) errs.push('Discount per gallon cannot exceed the price per gallon.');
  if (!(p.flatDiscount >= 0)) errs.push('Flat discount must be 0 or more.');
  if (!(p.odometer > 0)) errs.push('Odometer must be greater than 0.');
  if (!p.stationBrand.trim()) errs.push('Station brand is required.');
  if (!STATE_CODES.has(p.state)) errs.push('State must be a US state or DC.');
  return errs;
}
