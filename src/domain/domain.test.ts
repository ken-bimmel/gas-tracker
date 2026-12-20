import { describe, expect, it } from 'vitest';
import { analyzeChange } from './analysis';
import { buildBackup, parseBackup, planMerge } from './backup';
import { computeCost, deriveAll } from './calc';
import { parseCsv, parsePurchaseCsv, purchasesToCsv, neutralize, toCsv } from './csv';
import { newPurchaseDefaults } from './defaults';
import { findDuplicates } from './duplicates';
import { planCsvImport } from './importPlan';
import { appendMissing, moveStation, moveToTop, normalizeOrder, seedStations, setDefaultStation } from './stations';
import type { Car, Purchase } from './types';
import { parseDecimal, validatePurchase } from './validate';

const car = (id: string, name: string, extra: Partial<Car> = {}): Car => ({
  id, name, archived: false, createdAt: '2026-01-01T00:00:00.000Z', ...extra,
});
let n = 0;
const buy = (carId: string, odometer: number, when: string, extra: Partial<Purchase> = {}): Purchase => ({
  id: `p${++n}`, carId, purchasedAt: new Date(when).toISOString(), gallons: 10, pricePerGallon: 3.5,
  discountPerGallon: 0, flatDiscount: 0, odometer, stationBrand: 'Shell', membershipUsed: false,
  state: 'TX', city: 'Austin', createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}.000Z`,
  updatedAt: '2026-01-01T00:00:00.000Z', ...extra,
});

describe('computeCost', () => {
  it('matches the acceptance example', () => {
    const c = computeCost({ gallons: 10, pricePerGallon: 3.5, discountPerGallon: 0.1, flatDiscount: 2 });
    expect(c.totalCents).toBe(3200);
    expect(c.savingsCents).toBe(300);
    expect(c.netPerGallon).toBeCloseTo(3.2, 10);
    expect(c.effectivePrice).toBe(3.4);
  });
  it('avoids float drift and floors at zero', () => {
    expect(computeCost({ gallons: 0.1 + 0.2, pricePerGallon: 3.499, discountPerGallon: 0, flatDiscount: 0 }).totalCents).toBe(105);
    expect(computeCost({ gallons: 1, pricePerGallon: 1, discountPerGallon: 0, flatDiscount: 50 }).totalCents).toBe(0);
  });
});

describe('previous odometer inference', () => {
  const c = car('A', 'Civic');
  it('chains purchases and computes miles/MPG', () => {
    const ps = [buy('A', 10000, '2026-01-01T10:00'), buy('A', 10300, '2026-01-10T10:00'), buy('A', 10620, '2026-01-20T10:00')];
    const d = deriveAll([c], ps);
    expect(d.get(ps[0].id)!.previousOdometer).toBeNull();
    expect(d.get(ps[0].id)!.mpg).toBeNull();
    expect(d.get(ps[2].id)!.previousOdometer).toBe(10300);
    expect(d.get(ps[2].id)!.miles).toBe(320);
    expect(d.get(ps[2].id)!.mpg).toBe(32);
  });
  it('uses the car initial odometer for the first purchase', () => {
    const p = buy('A', 5200, '2026-01-01T10:00');
    expect(deriveAll([car('A', 'x', { initialOdometer: 5000 })], [p]).get(p.id)!.miles).toBe(200);
  });
  it('keeps cars independent', () => {
    const a = buy('A', 100, '2026-01-01T10:00'), b = buy('B', 9000, '2026-01-02T10:00');
    expect(deriveAll([c, car('B', 'B')], [a, b]).get(b.id)!.previousOdometer).toBeNull();
  });
  it('a lower odometer breaks the chain', () => {
    const ps = [buy('A', 10000, '2026-01-01T10:00'), buy('A', 50, '2026-01-10T10:00'), buy('A', 400, '2026-01-20T10:00')];
    const d = deriveAll([c], ps);
    expect(d.get(ps[1].id)).toMatchObject({ anomaly: true, miles: null, mpg: null, previousOdometer: 10000 });
    expect(d.get(ps[2].id)).toMatchObject({ previousOdometer: 50, miles: 350 });
  });
});

describe('analyzeChange', () => {
  const c = car('A', 'Civic');
  it('flags later records affected by a back-dated insert', () => {
    const a = buy('A', 10000, '2026-01-01T10:00'), b = buy('A', 10600, '2026-01-20T10:00');
    const mid = buy('A', 10300, '2026-01-10T10:00');
    const r = analyzeChange([c], [a, b], [a, b, mid], mid.id);
    expect(r.impacts).toHaveLength(1);
    expect(r.impacts[0]).toMatchObject({ id: b.id, before: { previousOdometer: 10000 }, after: { previousOdometer: 10300, miles: 300 } });
    expect(r.derived!.miles).toBe(300);
  });
  it('has no impact when appending, and reports odometer anomalies', () => {
    const a = buy('A', 10000, '2026-01-01T10:00');
    const z = buy('A', 10100, '2026-02-01T10:00');
    expect(analyzeChange([c], [a], [a, z], z.id).impacts).toEqual([]);
    const low = { ...z, odometer: 9000 };
    expect(analyzeChange([c], [a], [a, low], low.id).anomalies).toEqual([{ kind: 'lower-than-previous', other: 10000 }]);
    const hi = buy('A', 20000, '2026-01-05T10:00');
    const b = buy('A', 10500, '2026-01-20T10:00');
    expect(analyzeChange([c], [a, b], [a, b, hi], hi.id).anomalies).toEqual([{ kind: 'higher-than-next', other: 10500 }]);
  });
  it('reports the impact of deleting a middle record', () => {
    const a = buy('A', 10000, '2026-01-01T10:00'), m = buy('A', 10300, '2026-01-10T10:00'), b = buy('A', 10600, '2026-01-20T10:00');
    const r = analyzeChange([c], [a, m, b], [a, b]);
    expect(r.impacts.map((i) => i.id)).toEqual([b.id]);
  });
});

describe('duplicates', () => {
  it('detects same odometer, and same day/gallons/cost', () => {
    const e = buy('A', 10000, '2026-01-01T10:00');
    expect(findDuplicates(buy('A', 10000, '2026-02-01T10:00'), [e])).toHaveLength(1);
    expect(findDuplicates(buy('A', 10001, '2026-01-01T18:00'), [e])).toHaveLength(1);
    expect(findDuplicates(buy('A', 10001, '2026-01-02T10:00'), [e])).toHaveLength(0);
    expect(findDuplicates(buy('B', 10000, '2026-01-01T10:00'), [e])).toHaveLength(0);
    expect(findDuplicates(e, [e], e.id)).toHaveLength(0);
  });
});

describe('validation', () => {
  it('parses decimals strictly', () => {
    expect(parseDecimal('3.499', 3)).toBe(3.499);
    expect(parseDecimal('3.4999', 3)).toBeNull();
    expect(parseDecimal('', 3)).toBeNull();
    expect(parseDecimal('abc', 3)).toBeNull();
    expect(parseDecimal('.5', 3)).toBe(0.5);
  });
  it('allows a blank city', () => {
    const { id: _i, createdAt: _c, updatedAt: _u, ...p } = buy('A', 1, '2026-01-01T10:00', { city: '' });
    expect(validatePurchase(p)).toEqual([]);
    const csv = 'Car,Date and time,Gallons,Price per gallon,Odometer,Station brand,State\nCivic,2026-01-01T10:00:00,10,3.5,100,Shell,TX\n';
    const r = parsePurchaseCsv(csv).rows[0];
    expect(r.errors).toEqual([]);
    expect(r.purchase!.city).toBe('');
  });
  it('rejects a discount larger than the price', () => {
    const { id: _i, createdAt: _c, updatedAt: _u, ...p } = buy('A', 1, '2026-01-01T10:00', { discountPerGallon: 4 });
    expect(validatePurchase(p).join()).toMatch(/Discount per gallon cannot exceed/);
  });
});

describe('CSV', () => {
  const cars = [car('A', 'Civic'), car('B', 'Truck, "Big"')];
  it('round-trips quoting and neutralizes formulas', () => {
    expect(parseCsv(toCsv([['a,b', 'c"d', 'e\nf'], ['1', '', '3']]))).toEqual([['a,b', 'c"d', 'e\nf'], ['1', '', '3']]);
    expect(neutralize('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(neutralize('Shell')).toBe('Shell');
  });
  it('exports then re-imports without loss', () => {
    const ps = [
      buy('A', 10000, '2026-01-01T10:00', { city: '=evil()', stationBrand: "Casey's" }),
      buy('A', 10300, '2026-01-10T10:00', { discountPerGallon: 0.1, flatDiscount: 1.5, membershipUsed: true, gallons: 9.876 }),
      buy('B', 500, '2026-01-05T08:30', { city: 'Cañon City, CO', state: 'CO' }),
    ];
    const csv = purchasesToCsv(cars, ps, deriveAll(cars, ps));
    expect(csv).toContain("'=evil()");
    const parsed = parsePurchaseCsv(csv);
    expect(parsed.headerErrors).toEqual([]);
    expect(parsed.rows.every((r) => r.errors.length === 0)).toBe(true);
    const plan = planCsvImport(parsed.rows, cars, [], { createMissingCars: false, includeDuplicates: false });
    expect(plan.purchases).toHaveLength(3);
    const strip = (p: Purchase) => ({ ...p, id: '', createdAt: '', updatedAt: '', carId: cars.find((c) => c.id === p.carId)!.name });
    expect(plan.purchases.map(strip)).toEqual(ps.map((p) => strip(p)).map((p) => ({ ...p, carId: p.carId })));
  });
  it('flags bad rows and missing headers; skips duplicates; creates missing cars', () => {
    expect(parsePurchaseCsv('Car,Gallons\nA,1').headerErrors[0]).toMatch(/Missing required/);
    const good = 'Car,Date and time,Gallons,Price per gallon,Odometer,Station brand,State,City\n';
    const parsed = parsePurchaseCsv(
      good + 'Civic,2026-01-01T10:00:00,10,3.5,100,Shell,TX,Austin\nCivic,2026-01-02T10:00:00,x,3.5,200,Shell,TX,Austin\nNew,2026-01-03,5,3,300,BP,ZZ,Here\nNew,2026-01-03,5,3,300,BP,Texas,Here\n',
    );
    expect(parsed.rows.map((r) => r.errors.length > 0)).toEqual([false, true, true, false]);
    const existing = [buy('A', 100, '2026-01-01T10:00')];
    const plan = planCsvImport(parsed.rows, cars, existing, { createMissingCars: true, includeDuplicates: false });
    expect(plan.items.map((i) => i.status)).toEqual(['duplicate', 'error', 'error', 'ok']);
    expect(plan.newCars.map((c) => c.name)).toEqual(['New']);
    const noCreate = planCsvImport(parsed.rows, cars, existing, { createMissingCars: false, includeDuplicates: false });
    expect(noCreate.items[3].status).toBe('error');
    expect(noCreate.purchases).toHaveLength(0);
  });
});

describe('JSON backup', () => {
  const cars = [car('A', 'Civic', { archived: true, archivedAt: '2026-02-01T00:00:00.000Z', initialOdometer: 10 })];
  const ps = [buy('A', 100, '2026-01-01T10:00')];
  it('round-trips including archived cars', () => {
    const back = parseBackup(buildBackup(cars, ps));
    expect(back.cars).toEqual(cars);
    expect(back.purchases).toEqual(ps);
  });
  it('rejects malformed input with clear messages', () => {
    expect(() => parseBackup('nope')).toThrow(/not valid JSON/);
    expect(() => parseBackup('{}')).toThrow(/not a Gas Tracker backup/);
    const bad = JSON.parse(buildBackup(cars, ps));
    bad.purchases[0].carId = 'zzz';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/unknown car/);
    bad.purchases[0].carId = 'A';
    bad.purchases[0].state = 'ZZ';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/state/);
  });
  it('merge never duplicates by id and folds same-named cars', () => {
    const incoming = { cars: [car('X', 'civic')], purchases: [buy('X', 200, '2026-01-02T10:00'), ps[0]] };
    const plan = planMerge(cars, ps, incoming);
    expect(plan.cars).toEqual([]);
    expect(plan.purchases).toHaveLength(1);
    expect(plan.purchases[0].carId).toBe('A');
    expect(plan.skippedPurchases).toBe(1);
  });
});

describe('gas types', () => {
  const gas = [{ id: 'g1', name: 'Regular (87)' }, { id: 'g2', name: 'Diesel' }];
  const cars = [car('A', 'Civic', { defaultGasTypeId: 'g1' })];
  const ps = [buy('A', 100, '2026-01-01T10:00', { gasTypeId: 'g2' }), buy('A', 400, '2026-01-10T10:00')];

  it('round-trips through the JSON backup, and rejects unknown gas type ids', () => {
    const back = parseBackup(buildBackup(cars, ps, gas));
    expect(back.gasTypes).toEqual(gas);
    expect(back.cars[0].defaultGasTypeId).toBe('g1');
    expect(back.purchases[0].gasTypeId).toBe('g2');
    const bad = JSON.parse(buildBackup(cars, ps, gas));
    bad.purchases[0].gasTypeId = 'nope';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/unknown gas type/);
  });
  it('still reads version 1 backups (no gas types)', () => {
    const v1 = JSON.parse(buildBackup(cars, [buy('A', 5, '2026-01-01T10:00')], gas));
    v1.version = 1;
    delete v1.gasTypes;
    const back = parseBackup(JSON.stringify(v1));
    expect(back.gasTypes).toBeUndefined();
    expect(back.cars[0].defaultGasTypeId).toBeUndefined();
  });
  it('merge folds same-named gas types into existing ones', () => {
    const existing = [{ id: 'x', name: 'diesel' }];
    const plan = planMerge([], [], { cars, purchases: ps, gasTypes: gas }, existing);
    expect(plan.gasTypes.map((g) => g.id)).toEqual(['g1']);
    expect(plan.purchases[0].gasTypeId).toBe('x');
  });
  it('exports gas type names and re-imports them, creating missing types', () => {
    const csv = purchasesToCsv(cars, ps, deriveAll(cars, ps), gas);
    expect(csv.split('\r\n')[1]).toContain(',Shell,Diesel,');
    const parsed = parsePurchaseCsv(csv);
    const plan = planCsvImport(parsed.rows, cars, [], { createMissingCars: false, includeDuplicates: false }, [gas[0]]);
    expect(plan.newGasTypes.map((g) => g.name)).toEqual(['Diesel']);
    expect(plan.purchases[0].gasTypeId).toBe(plan.newGasTypes[0].id);
    expect(plan.purchases[1].gasTypeId).toBeUndefined();
  });
});

describe('gas stations', () => {
  const list = [
    { id: 'a', name: 'Shell', order: 0 },
    { id: 'b', name: 'BP', order: 1 },
    { id: 'c', name: 'Costco', order: 2 },
  ];
  const names = (l: typeof list) => normalizeOrder(l).map((x) => x.name);

  it('reorders, moves to top, and ignores moves past the ends', () => {
    expect(names(moveStation(list, 'c', -1))).toEqual(['Shell', 'Costco', 'BP']);
    expect(names(moveStation(list, 'a', 1))).toEqual(['BP', 'Shell', 'Costco']);
    expect(moveStation(list, 'a', -1)).toBe(list);
    expect(moveStation(list, 'c', 1)).toBe(list);
    expect(names(moveToTop(list, 'c'))).toEqual(['Costco', 'Shell', 'BP']);
    expect(moveToTop(list, 'a')).toBe(list);
  });
  it('keeps at most one default', () => {
    const a = setDefaultStation(list, 'b');
    expect(a.filter((x) => x.isDefault).map((x) => x.id)).toEqual(['b']);
    const b = setDefaultStation(a, 'c');
    expect(b.filter((x) => x.isDefault).map((x) => x.id)).toEqual(['c']);
    expect(setDefaultStation(b, null).some((x) => x.isDefault)).toBe(false);
  });
  it('appends missing names at the bottom, case-insensitively and without duplicates', () => {
    const added = appendMissing(list, ['shell', 'Joe\'s Gas', "joe's gas", ' ', 'Pilot']);
    expect(added.map((x) => [x.name, x.order])).toEqual([["Joe's Gas", 3], ['Pilot', 4]]);
  });
  it('seeds the typical brands in order', () => {
    const seed = seedStations();
    expect(seed.map((x) => x.order)).toEqual(seed.map((_, i) => i));
    expect(seed.some((x) => x.name === 'Shell')).toBe(true);
  });
  it('round-trips through the JSON backup with a single default, and v2 backups leave stations alone', () => {
    const withDefault = setDefaultStation(list, 'b');
    const back = parseBackup(buildBackup([car('A', 'Civic')], [], [], withDefault));
    expect(back.stations).toEqual(withDefault);
    const raw = JSON.parse(buildBackup([car('A', 'Civic')], [], [], list));
    raw.stations[0].isDefault = true;
    raw.stations[2].isDefault = true;
    expect(parseBackup(JSON.stringify(raw)).stations!.filter((x) => x.isDefault)).toHaveLength(1);
    raw.version = 2;
    delete raw.stations;
    expect(parseBackup(JSON.stringify(raw)).stations).toBeUndefined();
  });
  it('merge adds new stations at the bottom (never default) and brands used by incoming purchases', () => {
    const incoming = {
      cars: [car('A', 'Civic')],
      purchases: [buy('A', 1, '2026-01-01T10:00', { stationBrand: 'Pilot' })],
      stations: [{ id: 'z', name: 'Wawa', order: 0, isDefault: true }, { id: 'a2', name: 'shell', order: 1 }],
    };
    const plan = planMerge([], [], incoming, [], list);
    expect(plan.stations.map((x) => [x.name, x.order, !!x.isDefault])).toEqual([['Wawa', 3, false], ['Pilot', 4, false]]);
  });
  it('CSV import adds unknown brands to the bottom and reuses existing spelling', () => {
    const csv = 'Car,Date and time,Gallons,Price per gallon,Odometer,Station brand,State\nCivic,2026-01-01T10:00:00,10,3.5,100,SHELL,TX\nCivic,2026-01-02T10:00:00,10,3.5,200,Pilot,TX\n';
    const plan = planCsvImport(parsePurchaseCsv(csv).rows, [car('A', 'Civic')], [], { createMissingCars: false, includeDuplicates: false }, [], list);
    expect(plan.purchases.map((x) => x.stationBrand)).toEqual(['Shell', 'Pilot']);
    expect(plan.newStations.map((x) => x.name)).toEqual(['Pilot']);
  });
});

describe('driving type', () => {
  const cars = [car('A', 'Civic')];
  it('exports and re-imports driving type, leaving blanks blank', () => {
    const ps = [
      buy('A', 100, '2026-01-01T10:00', { drivingType: 'highway' }),
      buy('A', 400, '2026-01-10T10:00'),
    ];
    const csv = purchasesToCsv(cars, ps, deriveAll(cars, ps));
    const parsed = parsePurchaseCsv(csv);
    expect(parsed.rows.map((r) => r.purchase?.drivingType)).toEqual(['highway', undefined]);
  });
  it('accepts CSVs without the column and flags bad values', () => {
    const base = 'Car,Date and time,Gallons,Price per gallon,Odometer,Station brand,State';
    const ok = parsePurchaseCsv(`${base}\r\nCivic,2026-01-01T10:00,10,3.5,100,Shell,TX\r\n`);
    expect(ok.rows[0].errors).toEqual([]);
    const bad = parsePurchaseCsv(`${base},Driving type\r\nCivic,2026-01-01T10:00,10,3.5,100,Shell,TX,Offroad\r\n`);
    expect(bad.rows[0].errors[0]).toMatch(/Driving type/);
    const mixed = parsePurchaseCsv(`${base},Driving type\r\nCivic,2026-01-01T10:00,10,3.5,100,Shell,TX,mixed\r\n`);
    expect(mixed.rows[0].purchase?.drivingType).toBe('mixed');
  });
  it('round-trips through JSON backup and rejects invalid values', () => {
    const ps = [buy('A', 100, '2026-01-01T10:00', { drivingType: 'city' }), buy('A', 400, '2026-01-10T10:00')];
    const back = parseBackup(buildBackup(cars, ps));
    expect(back.purchases.map((p) => p.drivingType)).toEqual(['city', undefined]);
    const bad = JSON.parse(buildBackup(cars, ps));
    bad.purchases[0].drivingType = 'offroad';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/drivingType/);
  });
});

describe('new purchase defaults', () => {
  const st = (name: string, isDefault = false) => ({ id: name, name, order: 0, ...(isDefault ? { isDefault } : {}) });
  it('is blank with no records and no default station', () => {
    expect(newPurchaseDefaults([], [st('Shell')])).toEqual({ stationBrand: '', state: '', city: '' });
  });
  it('uses the default station when there are no records', () => {
    expect(newPurchaseDefaults([], [st('Shell'), st('Costco', true)])).toEqual({ stationBrand: 'Costco', state: '', city: '' });
  });
  it('uses the latest-dated record of any car, ignoring back-dated entries and the default station', () => {
    const ps = [
      buy('A', 1, '2026-03-01T10:00', { stationBrand: 'BP', state: 'OK', city: 'Tulsa' }),
      buy('B', 1, '2025-01-01T10:00', { stationBrand: 'Wawa', state: 'PA', city: 'Erie' }), // created last, dated earlier
    ];
    expect(newPurchaseDefaults(ps, [st('Costco', true)])).toEqual({ stationBrand: 'BP', state: 'OK', city: 'Tulsa' });
  });
  it('leaves city blank when the latest record has none', () => {
    const ps = [buy('A', 1, '2026-03-01T10:00', { city: '' })];
    expect(newPurchaseDefaults(ps, []).city).toBe('');
  });
});
