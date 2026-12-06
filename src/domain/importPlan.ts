import { findDuplicates } from './duplicates';
import type { ParsedCsvRow } from './csv';
import { appendMissing, findStation } from './stations';
import { newId, type Car, type GasType, type Purchase, type Station } from './types';

export type ImportStatus = 'ok' | 'duplicate' | 'error';

export interface ImportItem {
  row: ParsedCsvRow;
  status: ImportStatus;
  messages: string[];
  willImport: boolean;
  /** True when the row needs a car that doesn't exist yet. */
  needsNewCar: boolean;
}

export interface CsvImportPlan {
  items: ImportItem[];
  newCars: Car[];
  newGasTypes: GasType[];
  /** Station brands from the file that weren't in the list; appended at the bottom. */
  newStations: Station[];
  purchases: Purchase[];
  /** Names of cars that don't exist yet. */
  missingCars: string[];
}

export interface CsvImportOptions {
  createMissingCars: boolean;
  includeDuplicates: boolean;
}

/**
 * Turn parsed CSV rows into a commit-ready plan. Cars are matched by name
 * (case-insensitive); derived columns in the file are ignored and recomputed.
 */
export function planCsvImport(
  rows: ParsedCsvRow[],
  cars: Car[],
  purchases: Purchase[],
  opts: CsvImportOptions,
  gasTypes: GasType[] = [],
  stations: Station[] = [],
): CsvImportPlan {
  const now = new Date().toISOString();
  const carByName = new Map(cars.map((c) => [c.name.toLowerCase(), c]));
  const missing = new Map<string, string>(); // lower -> display
  for (const r of rows) {
    if (r.purchase && r.carName && !carByName.has(r.carName.toLowerCase())) {
      if (!missing.has(r.carName.toLowerCase())) missing.set(r.carName.toLowerCase(), r.carName);
    }
  }
  const newCarByName = new Map<string, Car>();
  if (opts.createMissingCars) {
    for (const [lower, name] of missing) {
      newCarByName.set(lower, { id: newId(), name, archived: false, createdAt: now });
    }
  }

  // Gas types named in the file that don't exist yet are created (only if a row using them imports).
  const gasByName = new Map(gasTypes.map((g) => [g.name.toLowerCase(), g]));
  const pendingGas = new Map<string, GasType>();
  const usedNewGas = new Set<string>();
  const resolveGas = (name: string): GasType | undefined => {
    if (!name) return undefined;
    const key = name.toLowerCase();
    const hit = gasByName.get(key) ?? pendingGas.get(key);
    if (hit) return hit;
    const created = { id: newId(), name };
    pendingGas.set(key, created);
    return created;
  };

  const working: Purchase[] = [...purchases];
  const out: Purchase[] = [];
  const usedNewCars = new Set<string>();
  const items: ImportItem[] = rows.map((row) => {
    if (!row.purchase) return { row, status: 'error', messages: row.errors, willImport: false, needsNewCar: false };
    const lower = row.carName.toLowerCase();
    const existing = carByName.get(lower);
    const created = newCarByName.get(lower);
    const needsNewCar = !existing;
    const car = existing ?? created;
    if (!car) {
      return {
        row,
        status: 'error',
        messages: [`Car "${row.carName}" does not exist. Enable "create missing cars" to import this row.`],
        willImport: false,
        needsNewCar,
      };
    }
    const now2 = new Date().toISOString();
    const gas = resolveGas(row.gasTypeName);
    const candidate: Purchase = {
      ...row.purchase,
      stationBrand: findStation(stations, row.purchase.stationBrand)?.name ?? row.purchase.stationBrand,
      ...(gas ? { gasTypeId: gas.id } : {}),
      id: newId(),
      carId: car.id,
      createdAt: now2,
      updatedAt: now2,
    };
    const dups = findDuplicates(candidate, working);
    if (dups.length && !opts.includeDuplicates) {
      return {
        row,
        status: 'duplicate',
        messages: ['Possible duplicate of an existing or earlier record (same car and odometer, or same day, gallons and cost).'],
        willImport: false,
        needsNewCar,
      };
    }
    working.push(candidate);
    out.push(candidate);
    if (created) usedNewCars.add(created.id);
    if (gas && pendingGas.has(gas.name.toLowerCase())) usedNewGas.add(gas.id);
    return {
      row,
      status: dups.length ? 'duplicate' : 'ok',
      messages: dups.length ? ['Possible duplicate (included at your request).'] : [],
      willImport: true,
      needsNewCar,
    };
  });

  return {
    items,
    newCars: [...newCarByName.values()].filter((c) => usedNewCars.has(c.id)),
    newStations: appendMissing(stations, out.map((p) => p.stationBrand)),
    newGasTypes: [...pendingGas.values()].filter((g) => usedNewGas.has(g.id)),
    purchases: out,
    missingCars: [...missing.values()],
  };
}
