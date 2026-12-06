import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Car, Purchase } from '../domain/types';
import { openDB } from 'idb';
import { DEFAULT_GAS_TYPES } from '../domain/constants';
import * as db from './db';

const car = (id: string): Car => ({ id, name: id, archived: false, createdAt: 'x' });
const p = (id: string, carId: string): Purchase => ({
  id, carId, purchasedAt: '2026-01-01T00:00:00.000Z', gallons: 1, pricePerGallon: 1, discountPerGallon: 0,
  flatDiscount: 0, odometer: 1, stationBrand: 'Shell', membershipUsed: false, state: 'TX', city: 'A', createdAt: 'x', updatedAt: 'x',
});

describe('storage', () => {
  it('persists, cascades deletes and replaces atomically', async () => {
    const d = await db.openDatabase('t1');
    await db.putMany(d, [car('A'), car('B')], [p('1', 'A'), p('2', 'A'), p('3', 'B')]);
    await db.saveMeta(d, { lastCarId: 'A', lastState: 'TX' });
    let all = await db.loadAll(d);
    expect(all.cars).toHaveLength(2);
    expect(all.meta.lastCarId).toBe('A');
    await db.deleteCarCascade(d, 'A');
    all = await db.loadAll(d);
    expect(all.cars.map((c) => c.id)).toEqual(['B']);
    expect(all.purchases.map((x) => x.id)).toEqual(['3']);
    await db.replaceAll(d, [car('Z')], []);
    all = await db.loadAll(d);
    expect(all.cars.map((c) => c.id)).toEqual(['Z']);
    expect(all.purchases).toEqual([]);
    d.close();
    const again = await db.openDatabase('t1');
    expect((await db.loadAll(again)).cars).toHaveLength(1);
  });

  it('seeds the typical gas types once on a fresh database', async () => {
    const d = await db.openDatabase('t2');
    expect((await db.loadAll(d)).gasTypes.map((g) => g.name)).toEqual(
      expect.arrayContaining(DEFAULT_GAS_TYPES.map((g) => g.name)),
    );
    await db.deleteGasType(d, 'gas-diesel');
    d.close();
    const again = await db.openDatabase('t2'); // reopening must not re-seed
    expect((await db.loadAll(again)).gasTypes.some((g) => g.id === 'gas-diesel')).toBe(false);
  });

  it('upgrades a version 1 database, keeping data and adding gas types', async () => {
    const old = await openDB('t3', 1, {
      upgrade(d) {
        d.createObjectStore('cars', { keyPath: 'id' });
        d.createObjectStore('purchases', { keyPath: 'id' }).createIndex('carId', 'carId');
        d.createObjectStore('meta', { keyPath: 'key' });
      },
    });
    await old.put('cars', car('A'));
    await old.put('purchases', p('1', 'A'));
    old.close();
    const d = await db.openDatabase('t3');
    const all = await db.loadAll(d);
    expect(all.cars).toHaveLength(1);
    expect(all.purchases[0].gasTypeId).toBeUndefined();
    expect(all.gasTypes).toHaveLength(DEFAULT_GAS_TYPES.length);
  });

  it('replaceAll leaves gas types alone unless given them', async () => {
    const d = await db.openDatabase('t4');
    await db.replaceAll(d, [], []);
    expect((await db.loadAll(d)).gasTypes).toHaveLength(DEFAULT_GAS_TYPES.length);
    await db.replaceAll(d, [], [], [{ id: 'z', name: 'Z' }]);
    expect((await db.loadAll(d)).gasTypes).toEqual([{ id: 'z', name: 'Z' }]);
  });
});
