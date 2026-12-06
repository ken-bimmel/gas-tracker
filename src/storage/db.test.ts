import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Car, Purchase } from '../domain/types';
import { openDB } from 'idb';
import { DEFAULT_GAS_TYPES } from '../domain/constants';
import { seedStations } from '../domain/stations';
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

  it('seeds stations, and on upgrade appends custom brands already used by purchases', async () => {
    const old = await openDB('t5', 2, {
      upgrade(d) {
        d.createObjectStore('cars', { keyPath: 'id' });
        d.createObjectStore('purchases', { keyPath: 'id' }).createIndex('carId', 'carId');
        d.createObjectStore('meta', { keyPath: 'key' });
        d.createObjectStore('gasTypes', { keyPath: 'id' });
      },
    });
    await old.put('purchases', { ...p('1', 'A'), stationBrand: "Joe's Gas" });
    await old.put('purchases', { ...p('2', 'A'), stationBrand: 'shell' });
    old.close();
    const d = await db.openDatabase('t5');
    const { stations } = await db.loadAll(d);
    const names = stations.map((s) => s.name);
    expect(names.slice(0, 3)).toEqual(seedStations().slice(0, 3).map((s) => s.name));
    expect(names[names.length - 1]).toBe("Joe's Gas");
    expect(names.filter((n) => n.toLowerCase() === 'shell')).toHaveLength(1);
    expect(stations.map((s) => s.order)).toEqual(stations.map((_, i) => i));
  });

  it('persists station order and default, and creates a station atomically with its purchase', async () => {
    const d = await db.openDatabase('t6');
    const seed = seedStations();
    const next = [{ ...seed[3], order: 0, isDefault: true }, { ...seed[0], order: 1 }];
    await db.replaceStations(d, next);
    expect((await db.loadAll(d)).stations).toEqual(next);
    await db.putPurchaseWithStations(d, p('9', 'A'), [{ id: 'n', name: 'New', order: 2 }]);
    const all = await db.loadAll(d);
    expect(all.stations.map((s) => s.name)).toEqual([seed[3].name, seed[0].name, 'New']);
    expect(all.purchases.map((x) => x.id)).toEqual(['9']);
  });
});
