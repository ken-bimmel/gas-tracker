import type { Car, Purchase } from './types';

/** Decimal -> integer thousandths, avoiding float drift. */
export const toMilli = (n: number): number => Math.round(n * 1000);

export interface CostBreakdown {
  /** pricePerGallon - discountPerGallon */
  effectivePrice: number;
  totalCents: number;
  savingsCents: number;
  /** total cost / gallons */
  netPerGallon: number;
}

type CostInput = Pick<Purchase, 'gallons' | 'pricePerGallon' | 'discountPerGallon' | 'flatDiscount'>;

export function computeCost(p: CostInput): CostBreakdown {
  const gal = toMilli(p.gallons);
  const price = toMilli(p.pricePerGallon);
  const disc = toMilli(p.discountPerGallon);
  const flat = Math.round(p.flatDiscount * 100);
  const eff = price - disc;
  // eff (1e-3 $) * gal (1e-3 gal) = 1e-6 $ ; /1e4 -> cents
  const gross = Math.round((eff * gal) / 10000);
  const totalCents = Math.max(0, gross - flat);
  const savingsCents = Math.round((disc * gal) / 10000) + flat;
  return {
    effectivePrice: eff / 1000,
    totalCents,
    savingsCents,
    netPerGallon: gal > 0 ? totalCents / 100 / (gal / 1000) : 0,
  };
}

export interface Derived extends CostBreakdown {
  previousOdometer: number | null;
  miles: number | null;
  mpg: number | null;
  costPerMile: number | null;
  /** Odometer is lower than the previous reading (mileage chain broken). */
  anomaly: boolean;
}

/** Order: date/time, then odometer, then creation time. */
export function comparePurchases(a: Purchase, b: Purchase): number {
  return (
    Date.parse(a.purchasedAt) - Date.parse(b.purchasedAt) ||
    a.odometer - b.odometer ||
    (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

export function sortedForCar(purchases: Purchase[], carId: string): Purchase[] {
  return purchases.filter((p) => p.carId === carId).sort(comparePurchases);
}

/** Derived values for every purchase. Previous odometer is inferred per car. */
export function deriveAll(cars: Car[], purchases: Purchase[]): Map<string, Derived> {
  const out = new Map<string, Derived>();
  const byCar = new Map<string, Purchase[]>();
  for (const p of purchases) {
    const list = byCar.get(p.carId);
    if (list) list.push(p);
    else byCar.set(p.carId, [p]);
  }
  const carById = new Map(cars.map((c) => [c.id, c]));
  for (const [carId, list] of byCar) {
    list.sort(comparePurchases);
    let prev: number | null = carById.get(carId)?.initialOdometer ?? null;
    for (const p of list) {
      const cost = computeCost(p);
      const miles = prev != null && p.odometer > prev ? Math.round((p.odometer - prev) * 10) / 10 : null;
      out.set(p.id, {
        ...cost,
        previousOdometer: prev,
        miles,
        mpg: miles != null && p.gallons > 0 ? miles / p.gallons : null,
        costPerMile: miles != null ? cost.totalCents / 100 / miles : null,
        anomaly: prev != null && p.odometer < prev,
      });
      prev = p.odometer;
    }
  }
  return out;
}
