import { comparePurchases, deriveAll, type Derived } from './calc';
import type { Car, Purchase } from './types';

export interface ImpactRow {
  id: string;
  purchasedAt: string;
  carName: string;
  before: Pick<Derived, 'previousOdometer' | 'miles' | 'mpg'>;
  after: Pick<Derived, 'previousOdometer' | 'miles' | 'mpg'>;
}

export interface Anomaly {
  kind: 'lower-than-previous' | 'higher-than-next';
  /** The conflicting neighbouring odometer reading. */
  other: number;
}

export interface ChangeAnalysis {
  /** Derived values of the edited/new record in the "after" world. */
  derived?: Derived;
  anomalies: Anomaly[];
  /** OTHER records whose previous odometer / miles / MPG would change. */
  impacts: ImpactRow[];
}

const pick = (d: Derived) => ({ previousOdometer: d.previousOdometer, miles: d.miles, mpg: d.mpg });

/**
 * Compare derived values before and after a change. `editedId` is the record being
 * added/edited (excluded from impacts); omit it for deletions.
 */
export function analyzeChange(
  cars: Car[],
  before: Purchase[],
  after: Purchase[],
  editedId?: string,
): ChangeAnalysis {
  const dBefore = deriveAll(cars, before);
  const dAfter = deriveAll(cars, after);
  const carName = new Map(cars.map((c) => [c.id, c.name]));
  const byId = new Map(after.map((p) => [p.id, p]));
  const impacts: ImpactRow[] = [];
  for (const [id, a] of dAfter) {
    if (id === editedId) continue;
    const b = dBefore.get(id);
    if (!b) continue;
    if (a.previousOdometer !== b.previousOdometer || a.miles !== b.miles) {
      const p = byId.get(id)!;
      impacts.push({
        id,
        purchasedAt: p.purchasedAt,
        carName: carName.get(p.carId) ?? '',
        before: pick(b),
        after: pick(a),
      });
    }
  }
  impacts.sort((x, y) => Date.parse(x.purchasedAt) - Date.parse(y.purchasedAt));

  const anomalies: Anomaly[] = [];
  const edited = editedId ? byId.get(editedId) : undefined;
  const derived = editedId ? dAfter.get(editedId) : undefined;
  if (edited && derived) {
    if (derived.anomaly && derived.previousOdometer != null) {
      anomalies.push({ kind: 'lower-than-previous', other: derived.previousOdometer });
    }
    const next = after
      .filter((p) => p.carId === edited.carId && p.id !== edited.id)
      .sort(comparePurchases)
      .find((p) => comparePurchases(p, edited) > 0);
    if (next && next.odometer < edited.odometer) {
      anomalies.push({ kind: 'higher-than-next', other: next.odometer });
    }
  }
  return { derived, anomalies, impacts };
}
