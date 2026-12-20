import type { Purchase, Station } from './types';

export interface FormDefaults {
  stationBrand: string;
  state: string;
  city: string;
}

/** The record with the latest purchase date/time across all cars (ties: most recently created). */
export function latestPurchase(purchases: Purchase[]): Purchase | undefined {
  let best: Purchase | undefined;
  for (const p of purchases) {
    if (
      !best ||
      p.purchasedAt > best.purchasedAt ||
      (p.purchasedAt === best.purchasedAt && p.createdAt > best.createdAt)
    ) {
      best = p;
    }
  }
  return best;
}

/**
 * Station, state and city pre-filled on a new purchase: taken from the latest-dated record;
 * with no records, the station falls back to the default station and the rest are blank.
 */
export function newPurchaseDefaults(purchases: Purchase[], stations: Station[]): FormDefaults {
  const last = latestPurchase(purchases);
  if (!last) return { stationBrand: stations.find((s) => s.isDefault)?.name ?? '', state: '', city: '' };
  return { stationBrand: last.stationBrand, state: last.state, city: last.city ?? '' };
}
