import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_GAS_TYPES } from '../domain/constants';
import type { Car, GasType, Meta, Purchase } from '../domain/types';

interface Schema extends DBSchema {
  cars: { key: string; value: Car };
  purchases: { key: string; value: Purchase; indexes: { carId: string } };
  gasTypes: { key: string; value: GasType };
  meta: { key: string; value: Meta & { key: string } };
}

const NAME = 'gas-tracker';
const META_KEY = 'prefs';

export type Db = IDBPDatabase<Schema>;

export async function openDatabase(name = NAME): Promise<Db> {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available in this browser.');
  return openDB<Schema>(name, 2, {
    upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('cars', { keyPath: 'id' });
        const p = db.createObjectStore('purchases', { keyPath: 'id' });
        p.createIndex('carId', 'carId');
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (oldVersion < 2) {
        // Gas types arrive in v2; seed the typical list exactly once.
        const g = db.createObjectStore('gasTypes', { keyPath: 'id' });
        for (const t of DEFAULT_GAS_TYPES) void tx.objectStore('gasTypes').put(t);
        void g;
      }
    },
  });
}

export async function loadAll(db: Db): Promise<{ cars: Car[]; purchases: Purchase[]; gasTypes: GasType[]; meta: Meta }> {
  const [cars, purchases, gasTypes, metaRow] = await Promise.all([
    db.getAll('cars'),
    db.getAll('purchases'),
    db.getAll('gasTypes'),
    db.get('meta', META_KEY),
  ]);
  const meta: Meta = metaRow ? { lastCarId: metaRow.lastCarId, lastState: metaRow.lastState, lastCity: metaRow.lastCity } : {};
  return { cars, purchases, gasTypes, meta };
}

export const putCar = (db: Db, car: Car) => db.put('cars', car);
export const putGasType = (db: Db, g: GasType) => db.put('gasTypes', g);
export const deleteGasType = (db: Db, id: string) => db.delete('gasTypes', id);
export const putPurchase = (db: Db, p: Purchase) => db.put('purchases', p);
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
export async function putMany(db: Db, cars: Car[], purchases: Purchase[], gasTypes: GasType[] = []): Promise<void> {
  const tx = db.transaction(['cars', 'purchases', 'gasTypes'], 'readwrite');
  await Promise.all([
    ...gasTypes.map((g) => tx.objectStore('gasTypes').put(g)),
    ...cars.map((c) => tx.objectStore('cars').put(c)),
    ...purchases.map((p) => tx.objectStore('purchases').put(p)),
  ]);
  await tx.done;
}

/**
 * Replace all cars and purchases (and gas types, when given) in a single transaction
 * (all-or-nothing).
 */
export async function replaceAll(db: Db, cars: Car[], purchases: Purchase[], gasTypes?: GasType[]): Promise<void> {
  const tx = db.transaction(['cars', 'purchases', 'gasTypes'], 'readwrite');
  await Promise.all([tx.objectStore('cars').clear(), tx.objectStore('purchases').clear()]);
  if (gasTypes) await tx.objectStore('gasTypes').clear();
  await Promise.all([
    ...(gasTypes ?? []).map((g) => tx.objectStore('gasTypes').put(g)),
    ...cars.map((c) => tx.objectStore('cars').put(c)),
    ...purchases.map((p) => tx.objectStore('purchases').put(p)),
  ]);
  await tx.done;
}
