import { computeCost } from './calc';
import type { Purchase } from './types';

type Candidate = Pick<
  Purchase,
  'carId' | 'purchasedAt' | 'gallons' | 'pricePerGallon' | 'discountPerGallon' | 'flatDiscount' | 'odometer'
>;

export function dayKey(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Possible duplicates: same car and odometer, or same car, gallons and total cost
 * on the same calendar day.
 */
export function findDuplicates(candidate: Candidate, existing: Purchase[], excludeId?: string): Purchase[] {
  const cost = computeCost(candidate).totalCents;
  const day = dayKey(candidate.purchasedAt);
  return existing.filter((p) => {
    if (p.id === excludeId || p.carId !== candidate.carId) return false;
    if (p.odometer === candidate.odometer) return true;
    return (
      dayKey(p.purchasedAt) === day &&
      p.gallons === candidate.gallons &&
      computeCost(p).totalCents === cost
    );
  });
}
