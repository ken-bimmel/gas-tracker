import { STATE_CODES } from './constants';
import { appendMissing, findStation, normalizeOrder } from './stations';
import { parseDrivingType, type Car, type GasType, type Purchase, type Station } from './types';
import { validatePurchase } from './validate';

export interface Backup {
  app: 'gas-tracker';
  version: 4;
  exportedAt: string;
  gasTypes: GasType[];
  stations: Station[];
  cars: Car[];
  purchases: Purchase[];
}

export function buildBackup(
  cars: Car[],
  purchases: Purchase[],
  gasTypes: GasType[] = [],
  stations: Station[] = [],
): string {
  const b: Backup = {
    app: 'gas-tracker',
    version: 4,
    exportedAt: new Date().toISOString(),
    gasTypes,
    stations,
    cars,
    purchases,
  };
  return JSON.stringify(b, null, 2);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const optNum = (v: unknown) => v === undefined || v === null || isNum(v);
const optStr = (v: unknown) => v === undefined || v === null || typeof v === 'string';

function readGasType(v: unknown, i: number): GasType {
  if (!isObj(v)) throw new Error(`gasTypes[${i}] is not an object.`);
  if (!isStr(v.id)) throw new Error(`gasTypes[${i}] has no id.`);
  if (!isStr(v.name) || !v.name.trim()) throw new Error(`gasTypes[${i}] has no name.`);
  return { id: v.id, name: v.name.trim() };
}

function readStation(v: unknown, i: number): Station {
  if (!isObj(v)) throw new Error(`stations[${i}] is not an object.`);
  if (!isStr(v.id)) throw new Error(`stations[${i}] has no id.`);
  if (!isStr(v.name) || !v.name.trim()) throw new Error(`stations[${i}] has no name.`);
  if (!isNum(v.order)) throw new Error(`stations[${i}] has no order.`);
  const s: Station = { id: v.id, name: v.name.trim(), order: v.order };
  if (v.isDefault === true) s.isDefault = true;
  return s;
}

function readCar(v: unknown, i: number, gasIds: Set<string> | null): Car {
  if (!isObj(v)) throw new Error(`cars[${i}] is not an object.`);
  if (!isStr(v.id)) throw new Error(`cars[${i}] has no id.`);
  if (!isStr(v.name)) throw new Error(`cars[${i}] has no name.`);
  if (!optStr(v.make) || !optStr(v.model) || !optNum(v.year) || !optNum(v.initialOdometer)) {
    throw new Error(`cars[${i}] ("${v.name}") has invalid optional fields.`);
  }
  const car: Car = {
    id: v.id,
    name: v.name.trim(),
    archived: v.archived === true,
    createdAt: isStr(v.createdAt) ? v.createdAt : new Date().toISOString(),
  };
  if (gasIds && isStr(v.defaultGasTypeId)) {
    if (!gasIds.has(v.defaultGasTypeId)) throw new Error(`cars[${i}] ("${v.name}") refers to an unknown gas type.`);
    car.defaultGasTypeId = v.defaultGasTypeId;
  }
  if (v.make) car.make = v.make as string;
  if (v.model) car.model = v.model as string;
  if (isNum(v.year)) car.year = v.year;
  if (isNum(v.initialOdometer)) car.initialOdometer = v.initialOdometer;
  if (car.archived && isStr(v.archivedAt)) car.archivedAt = v.archivedAt;
  return car;
}

function readPurchase(v: unknown, i: number, carIds: Set<string>, gasIds: Set<string> | null): Purchase {
  if (!isObj(v)) throw new Error(`purchases[${i}] is not an object.`);
  if (!isStr(v.id)) throw new Error(`purchases[${i}] has no id.`);
  if (!isStr(v.carId) || !carIds.has(v.carId)) throw new Error(`purchases[${i}] refers to an unknown car.`);
  for (const k of ['gallons', 'pricePerGallon', 'discountPerGallon', 'flatDiscount', 'odometer'] as const) {
    if (!isNum(v[k])) throw new Error(`purchases[${i}].${k} is not a number.`);
  }
  if (!isStr(v.purchasedAt) || !Number.isFinite(Date.parse(v.purchasedAt))) {
    throw new Error(`purchases[${i}].purchasedAt is not a valid date.`);
  }
  if (typeof v.stationBrand !== 'string' || (v.city != null && typeof v.city !== 'string') || typeof v.state !== 'string') {
    throw new Error(`purchases[${i}] has invalid brand, city, or state.`);
  }
  if (typeof v.membershipUsed !== 'boolean') throw new Error(`purchases[${i}].membershipUsed must be true or false.`);
  if (!STATE_CODES.has(v.state)) throw new Error(`purchases[${i}].state "${v.state}" is not a US state or DC.`);
  const now = new Date().toISOString();
  const p: Purchase = {
    id: v.id,
    carId: v.carId,
    purchasedAt: new Date(v.purchasedAt).toISOString(),
    gallons: v.gallons as number,
    pricePerGallon: v.pricePerGallon as number,
    discountPerGallon: v.discountPerGallon as number,
    flatDiscount: v.flatDiscount as number,
    odometer: v.odometer as number,
    stationBrand: v.stationBrand,
    membershipUsed: v.membershipUsed,
    state: v.state,
    city: (v.city as string | undefined | null) ?? '',
    createdAt: isStr(v.createdAt) ? v.createdAt : now,
    updatedAt: isStr(v.updatedAt) ? v.updatedAt : now,
  };
  if (gasIds && isStr(v.gasTypeId)) {
    if (!gasIds.has(v.gasTypeId)) throw new Error(`purchases[${i}] refers to an unknown gas type.`);
    p.gasTypeId = v.gasTypeId;
  }
  if (v.drivingType != null) {
    const dt = typeof v.drivingType === 'string' ? parseDrivingType(v.drivingType) : null;
    if (!dt) throw new Error(`purchases[${i}].drivingType must be highway, city, or mixed.`);
    p.drivingType = dt;
  }
  const problems = validatePurchase(p);
  if (problems.length) throw new Error(`purchases[${i}]: ${problems[0]}`);
  return p;
}

/** Validates a JSON backup. Throws an Error with a clear message when malformed. */
export function parseBackup(text: string): {
  cars: Car[];
  purchases: Purchase[];
  gasTypes?: GasType[];
  stations?: Station[];
} {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isObj(raw) || raw.app !== 'gas-tracker') throw new Error('This is not a Gas Tracker backup file.');
  if (raw.version !== 1 && raw.version !== 2 && raw.version !== 3 && raw.version !== 4) throw new Error(`Unsupported backup version: ${String(raw.version)}.`);
  if (!Array.isArray(raw.cars) || !Array.isArray(raw.purchases)) {
    throw new Error('The backup is missing its cars or purchases list.');
  }
  // Version 1 backups predate gas types; leave the user's gas types alone for those.
  let gasTypes: GasType[] | undefined;
  if (raw.version !== 1) {
    if (!Array.isArray(raw.gasTypes)) throw new Error('The backup is missing its gas types list.');
    gasTypes = raw.gasTypes.map(readGasType);
    const gids = new Set<string>();
    const gnames = new Set<string>();
    for (const g of gasTypes) {
      if (gids.has(g.id)) throw new Error(`Duplicate gas type id: ${g.id}.`);
      if (gnames.has(g.name.toLowerCase())) throw new Error(`Duplicate gas type name: ${g.name}.`);
      gids.add(g.id);
      gnames.add(g.name.toLowerCase());
    }
  }
  // Version 3 added the ordered station list; older backups leave the user's list alone.
  let stations: Station[] | undefined;
  if (raw.version === 3 || raw.version === 4) {
    if (!Array.isArray(raw.stations)) throw new Error('The backup is missing its gas stations list.');
    stations = raw.stations.map(readStation);
    const sids = new Set<string>();
    const snames = new Set<string>();
    for (const s of stations) {
      if (sids.has(s.id)) throw new Error(`Duplicate station id: ${s.id}.`);
      if (snames.has(s.name.toLowerCase())) throw new Error(`Duplicate station name: ${s.name}.`);
      sids.add(s.id);
      snames.add(s.name.toLowerCase());
    }
    // Keep a single default (the first, in dropdown order).
    stations = normalizeOrder(stations);
    let seenDefault = false;
    stations = stations.map((s) => {
      if (!s.isDefault) return s;
      if (seenDefault) return { id: s.id, name: s.name, order: s.order };
      seenDefault = true;
      return s;
    });
  }
  const gasIds = gasTypes ? new Set(gasTypes.map((g) => g.id)) : null;
  const cars = raw.cars.map((c, i) => readCar(c, i, gasIds));
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const c of cars) {
    if (ids.has(c.id)) throw new Error(`Duplicate car id: ${c.id}.`);
    if (names.has(c.name.toLowerCase())) throw new Error(`Duplicate car name: ${c.name}.`);
    ids.add(c.id);
    names.add(c.name.toLowerCase());
  }
  const purchases = raw.purchases.map((p, i) => readPurchase(p, i, ids, gasIds));
  const pids = new Set<string>();
  for (const p of purchases) {
    if (pids.has(p.id)) throw new Error(`Duplicate purchase id: ${p.id}.`);
    pids.add(p.id);
  }
  return { cars, purchases, gasTypes, stations };
}

export interface MergePlan {
  /** Stations to add (appended at the bottom of the existing list). */
  stations: Station[];
  gasTypes: GasType[];
  cars: Car[];
  purchases: Purchase[];
  skippedCars: number;
  skippedPurchases: number;
}

/**
 * Merge an imported backup into existing data without creating duplicates.
 * Records with an existing id are skipped; a car whose name matches an existing
 * car (different id) is folded into that car.
 */
export function planMerge(
  existingCars: Car[],
  existingPurchases: Purchase[],
  incoming: { cars: Car[]; purchases: Purchase[]; gasTypes?: GasType[]; stations?: Station[] },
  existingGasTypes: GasType[] = [],
  existingStations: Station[] = [],
): MergePlan {
  // Gas types: same id is skipped; same name (different id) folds into the existing type.
  const gasIdByName = new Map(existingGasTypes.map((g) => [g.name.toLowerCase(), g.id]));
  const existingGasIds = new Set(existingGasTypes.map((g) => g.id));
  const gasRemap = new Map<string, string>();
  const gasTypes: GasType[] = [];
  for (const g of incoming.gasTypes ?? []) {
    if (existingGasIds.has(g.id)) continue;
    const same = gasIdByName.get(g.name.toLowerCase());
    if (same) gasRemap.set(g.id, same);
    else gasTypes.push(g);
  }
  const mapGas = (id: string | undefined) => (id && gasRemap.has(id) ? gasRemap.get(id) : id);

  const carIdByName = new Map(existingCars.map((c) => [c.name.toLowerCase(), c.id]));
  const existingCarIds = new Set(existingCars.map((c) => c.id));
  const remap = new Map<string, string>();
  const cars: Car[] = [];
  let skippedCars = 0;
  for (const c of incoming.cars) {
    if (existingCarIds.has(c.id)) {
      skippedCars++;
      continue;
    }
    const sameName = carIdByName.get(c.name.toLowerCase());
    if (sameName) {
      remap.set(c.id, sameName);
      skippedCars++;
      continue;
    }
    cars.push(c.defaultGasTypeId ? { ...c, defaultGasTypeId: mapGas(c.defaultGasTypeId) } : c);
  }
  // Stations: names already present are skipped; the rest go to the bottom (never as default).
  const stations: Station[] = [];
  let order = existingStations.reduce((m, s) => Math.max(m, s.order), -1) + 1;
  for (const s of normalizeOrder(incoming.stations ?? [])) {
    if (findStation([...existingStations, ...stations], s.name)) continue;
    stations.push({ id: s.id, name: s.name, order: order++ });
  }
  const existingIds = new Set(existingPurchases.map((p) => p.id));
  const purchases: Purchase[] = [];
  let skippedPurchases = 0;
  for (const p of incoming.purchases) {
    if (existingIds.has(p.id)) {
      skippedPurchases++;
      continue;
    }
    const next = remap.has(p.carId) ? { ...p, carId: remap.get(p.carId)! } : p;
    purchases.push(p.gasTypeId ? { ...next, gasTypeId: mapGas(p.gasTypeId) } : next);
  }
  // Brands used by incoming purchases that aren't in the list yet also go to the bottom.
  stations.push(...appendMissing([...existingStations, ...stations], purchases.map((p) => p.stationBrand)));
  return { stations, gasTypes, cars, purchases, skippedCars, skippedPurchases };
}
