import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_GAS_TYPES } from '../domain/constants';
import { appendMissing, seedStations } from '../domain/stations';
import type { Car, GasType, Meta, Purchase, Station } from '../domain/types';

interface Schema extends DBSchema {
  cars: { key: string; value: Car };
  purchases: { key: string; value: Purchase; indexes: { carId: string } };
  gasTypes: { key: string; value: GasType };
  stations: { key: string; value: Station };
  meta: { key: string; value: Meta & { key: string } };
}

const NAME = 'gas-tracker';
const META_KEY = 'prefs';

export type Db = IDBPDatabase<Schema>;

export async function openDatabase(name = NAME): Promise<Db> {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available in this browser.');
  return openDB<Schema>(name, 3, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('cars', { keyPath: 'id' });
        const p = db.createObjectStore('purchases', { keyPath: 'id' });
        p.createIndex('carId', 'carId');
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (oldVersion < 2) {
        // Gas types arrive in v2; seed the typical list exactly once.
        db.createObjectStore('gasTypes', { keyPath: 'id' });
        for (const t of DEFAULT_GAS_TYPES) void tx.objectStore('gasTypes').put(t);
      }
      if (oldVersion < 3) {
        // Ordered, user-managed station list: the typical brands first, then any custom
        // brands already used by existing purchases (previously entered via "Other").
        db.createObjectStore('stations', { keyPath: 'id' });
        const seed = seedStations();
        const used = (await tx.objectStore('purchases').getAll()).map((p) => p.stationBrand).sort((a, b) => a.localeCompare(b));
        for (const s of [...seed, ...appendMissing(seed, used)]) void tx.objectStore('stations').put(s);
      }
    },
  });
}

export async function loadAll(db: Db): Promise<{ cars: Car[]; purchases: Purchase[]; gasTypes: GasType[]; stations: Station[]; meta: Meta }> {
  const [cars, purchases, gasTypes, stations, metaRow] = await Promise.all([
    db.getAll('cars'),
    db.getAll('purchases'),
    db.getAll('gasTypes'),
    db.getAll('stations'),
    db.get('meta', META_KEY),
  ]);
  const meta: Meta = metaRow ? { lastCarId: metaRow.lastCarId, lastState: metaRow.lastState, lastCity: metaRow.lastCity } : {};
  return { cars, purchases, gasTypes, stations: stations.sort((a, b) => a.order - b.order), meta };
}

export const putCar = (db: Db, car: Car) => db.put('cars', car);
export const putGasType = (db: Db, g: GasType) => db.put('gasTypes', g);
export const deleteGasType = (db: Db, id: string) => db.delete('gasTypes', id);
export const putPurchase = (db: Db, p: Purchase) => db.put('purchases', p);

/** Save a purchase together with any stations it created (all-or-nothing). */
export async function putPurchaseWithStations(db: Db, p: Purchase, stations: Station[]): Promise<void> {
  const tx = db.transaction(['purchases', 'stations'], 'readwrite');
  await Promise.all([tx.objectStore('purchases').put(p), ...stations.map((s) => tx.objectStore('stations').put(s))]);
  await tx.done;
}

/** Replace the whole station list (add / delete / reorder / default) atomically. */
export async function replaceStations(db: Db, stations: Station[]): Promise<void> {
  const tx = db.transaction('stations', 'readwrite');
  await tx.store.clear();
  await Promise.all(stations.map((s) => tx.store.put(s)));
  await tx.done;
}
export const deletePurchase = (db: Db, id: string) => db.delete('purchases', id);
export const saveMeta = (db: Db, meta: Meta) => db.put('meta', { key: META_KEY, ...meta });

/** Delete a car and all of its purchases atomically. */
export async function deleteCarCascade(db: Db, carId: string): Promise<void> {
  const tx = db.transaction(['cars', 'purchases'], 'readwrite');
  const keys = await tx.objectStore('purchases').index('carId').getAllKeys(carId);
  await Promise.all([...keys.map((k) => tx.objectStore('purchases').delete(k)), tx.objectStore('cars').delete(carId)]);
  await tx.done;
}

/** Add cars and purchases in a single transaction (all-or-nothing). */
export async function putMany(db: Db, cars: Car[], purchases: Purchase[], gasTypes: GasType[] = [], stations: Station[] = []): Promise<void> {
  const tx = db.transaction(['cars', 'purchases', 'gasTypes', 'stations'], 'readwrite');
  await Promise.all([
    ...gasTypes.map((g) => tx.objectStore('gasTypes').put(g)),
    ...stations.map((s) => tx.objectStore('stations').put(s)),
    ...cars.map((c) => tx.objectStore('cars').put(c)),
    ...purchases.map((p) => tx.objectStore('purchases').put(p)),
  ]);
  await tx.done;
}

/**
 * Replace all cars and purchases (and gas types, when given) in a single transaction
 * (all-or-nothing).
 */
export async function replaceAll(
  db: Db,
  cars: Car[],
  purchases: Purchase[],
  gasTypes?: GasType[],
  stations?: Station[],
): Promise<void> {
  const tx = db.transaction(['cars', 'purchases', 'gasTypes', 'stations'], 'readwrite');
  await Promise.all([tx.objectStore('cars').clear(), tx.objectStore('purchases').clear()]);
  if (gasTypes) await tx.objectStore('gasTypes').clear();
  if (stations) await tx.objectStore('stations').clear();
  await Promise.all([
    ...(gasTypes ?? []).map((g) => tx.objectStore('gasTypes').put(g)),
    ...(stations ?? []).map((s) => tx.objectStore('stations').put(s)),
    ...cars.map((c) => tx.objectStore('cars').put(c)),
    ...purchases.map((p) => tx.objectStore('purchases').put(p)),
  ]);
  await tx.done;
}
