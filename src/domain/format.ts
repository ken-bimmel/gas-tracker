const money2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money3 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});
const DASH = '—';

/** Totals, discounts, savings: two decimals. */
export const usd2 = (n: number | null | undefined): string => (n == null ? DASH : money2.format(n));
/** Per-gallon values: always three decimals. */
export const usd3 = (n: number | null | undefined): string => (n == null ? DASH : money3.format(n));
export const centsToUsd2 = (c: number): string => money2.format(c / 100);

export const num = (n: number | null | undefined, digits = 0): string =>
  n == null
    ? DASH
    : n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const odo = (n: number | null | undefined): string =>
  n == null ? DASH : n.toLocaleString('en-US', { maximumFractionDigits: 1 });
export const gal = (n: number | null | undefined): string => num(n, 3);
/** "Austin, TX", or just "TX" when no city was entered. */
export const place = (p: { city: string; state: string }): string => (p.city ? `${p.city}, ${p.state}` : p.state);
export const mpg = (n: number | null | undefined): string => num(n, 1);

const dtf = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
export const dateTime = (iso: string): string => dtf.format(new Date(iso));
