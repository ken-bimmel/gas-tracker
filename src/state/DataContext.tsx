import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deriveAll, type Derived } from '../domain/calc';
import { planMerge } from '../domain/backup';
import { appendMissing, normalizeOrder, sortStations } from '../domain/stations';
import type { CsvImportPlan } from '../domain/importPlan';
import type { Car, GasType, Meta, Purchase, Station } from '../domain/types';
import * as db from '../storage/db';

export interface Toast {
  message: string;
  severity: 'success' | 'error' | 'info';
}

export interface DataApi {
  ready: boolean;
  fatalError: string | null;
  cars: Car[];
  purchases: Purchase[];
  gasTypes: GasType[];
  /** Gas station dropdown list, in display order. */
  stations: Station[];
  meta: Meta;
  derived: Map<string, Derived>;
  toast: Toast | null;
  dismissToast: () => void;
  notify: (message: string, severity?: Toast['severity']) => void;
  /** Every action resolves true on success; on failure it shows an error toast and resolves false. */
  saveCar: (car: Car) => Promise<boolean>;
  setCarArchived: (id: string, archived: boolean) => Promise<boolean>;
  deleteCar: (id: string) => Promise<boolean>;
  saveGasType: (g: GasType) => Promise<boolean>;
  deleteGasType: (id: string) => Promise<boolean>;
  /** `newStations` are saved in the same transaction (used when "Other" creates a station). */
  savePurchase: (p: Purchase, newStations?: Station[]) => Promise<boolean>;
  saveStations: (next: Station[]) => Promise<boolean>;
  deletePurchase: (id: string) => Promise<boolean>;
  updateMeta: (patch: Partial<Meta>) => Promise<void>;
  importBackup: (incoming: { cars: Car[]; purchases: Purchase[]; gasTypes?: GasType[]; stations?: Station[] }, mode: 'replace' | 'merge') => Promise<boolean>;
  importCsv: (plan: CsvImportPlan) => Promise<boolean>;
}

const Ctx = createContext<DataApi | null>(null);

export function useData(): DataApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData must be used inside DataProvider');
  return v;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function DataProvider({ children }: { children: ReactNode }) {
  const dbRef = useRef<db.Db | null>(null);
  const [ready, setReady] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [gasTypes, setGasTypes] = useState<GasType[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [meta, setMeta] = useState<Meta>({});
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await db.openDatabase();
        const data = await db.loadAll(d);
        if (cancelled) return;
        dbRef.current = d;
        setCars(data.cars);
        setPurchases(data.purchases);
        setGasTypes(data.gasTypes);
        setStations(data.stations);
        setMeta(data.meta);
        setReady(true);
        // Ask the browser not to evict our data under storage pressure.
        navigator.storage?.persist?.().catch(() => undefined);
      } catch (e) {
        if (!cancelled) setFatalError(errText(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const derived = useMemo(() => deriveAll(cars, purchases), [cars, purchases]);
  const notify = useCallback((message: string, severity: Toast['severity'] = 'info') => setToast({ message, severity }), []);
  const dismissToast = useCallback(() => setToast(null), []);

  /** Run a storage write; memory state is only updated after the write succeeds. */
  const run = useCallback(async (fn: (d: db.Db) => Promise<void>, after: () => void): Promise<boolean> => {
    const d = dbRef.current;
    if (!d) {
      setToast({ message: 'Storage is not available, so nothing was saved.', severity: 'error' });
      return false;
    }
    try {
      await fn(d);
      after();
      return true;
    } catch (e) {
      const quota = e instanceof DOMException && e.name === 'QuotaExceededError';
      setToast({
        severity: 'error',
        message: quota
          ? 'Browser storage is full, so nothing was saved. Export a backup and free up space.'
          : `Could not save to browser storage: ${errText(e)}`,
      });
      return false;
    }
  }, []);

  const api = useMemo<DataApi>(
    () => ({
      ready,
      fatalError,
      cars,
      purchases,
      gasTypes,
      stations,
      meta,
      derived,
      toast,
      dismissToast,
      notify,
      saveCar: (car) =>
        run(
          (d) => db.putCar(d, car).then(() => undefined),
          () => setCars((cs) => (cs.some((c) => c.id === car.id) ? cs.map((c) => (c.id === car.id ? car : c)) : [...cs, car])),
        ),
      setCarArchived: (id, archived) => {
        const car = cars.find((c) => c.id === id);
        if (!car) return Promise.resolve(false);
        const next: Car = { ...car, archived };
        if (archived) next.archivedAt = new Date().toISOString();
        else delete next.archivedAt;
        return run(
          (d) => db.putCar(d, next).then(() => undefined),
          () => setCars((cs) => cs.map((c) => (c.id === id ? next : c))),
        );
      },
      deleteCar: (id) =>
        run(
          (d) => db.deleteCarCascade(d, id),
          () => {
            setCars((cs) => cs.filter((c) => c.id !== id));
            setPurchases((ps) => ps.filter((p) => p.carId !== id));
          },
        ),
      saveGasType: (g) =>
        run(
          (d) => db.putGasType(d, g).then(() => undefined),
          () => setGasTypes((gs) => (gs.some((x) => x.id === g.id) ? gs.map((x) => (x.id === g.id ? g : x)) : [...gs, g])),
        ),
      deleteGasType: (id) =>
        run(
          (d) => db.deleteGasType(d, id),
          () => setGasTypes((gs) => gs.filter((g) => g.id !== id)),
        ),
      saveStations: (next) => {
        const sorted = normalizeOrder(next);
        return run(
          (d) => db.replaceStations(d, sorted),
          () => setStations(sorted),
        );
      },
      savePurchase: (p, newStations = []) =>
        run(
          (d) => db.putPurchaseWithStations(d, p, newStations),
          () => {
            if (newStations.length) setStations((ss) => sortStations([...ss, ...newStations]));
            setPurchases((ps) => (ps.some((x) => x.id === p.id) ? ps.map((x) => (x.id === p.id ? p : x)) : [...ps, p]));
          },
        ),
      deletePurchase: (id) =>
        run(
          (d) => db.deletePurchase(d, id),
          () => setPurchases((ps) => ps.filter((p) => p.id !== id)),
        ),
      updateMeta: async (patch) => {
        const next = { ...meta, ...patch };
        setMeta(next);
        try {
          if (dbRef.current) await db.saveMeta(dbRef.current, next);
        } catch {
          /* preferences are best-effort */
        }
      },
      importBackup: (incoming, mode) => {
        if (mode === 'replace') {
          // Keep the current station list for older backups; always add brands the purchases use.
          const base = incoming.stations ?? stations;
          const nextStations = [...base, ...appendMissing(base, incoming.purchases.map((p) => p.stationBrand))];
          return run(
            (d) => db.replaceAll(d, incoming.cars, incoming.purchases, incoming.gasTypes, nextStations),
            () => {
              setStations(sortStations(nextStations));
              setCars(incoming.cars);
              setPurchases(incoming.purchases);
              if (incoming.gasTypes) setGasTypes(incoming.gasTypes);
            },
          );
        }
        const plan = planMerge(cars, purchases, incoming, gasTypes, stations);
        return run(
          (d) => db.putMany(d, plan.cars, plan.purchases, plan.gasTypes, plan.stations),
          () => {
            setStations((ss) => sortStations([...ss, ...plan.stations]));
            setGasTypes((gs) => [...gs, ...plan.gasTypes]);
            setCars((cs) => [...cs, ...plan.cars]);
            setPurchases((ps) => [...ps, ...plan.purchases]);
          },
        );
      },
      importCsv: (plan) =>
        run(
          (d) => db.putMany(d, plan.newCars, plan.purchases, plan.newGasTypes, plan.newStations),
          () => {
            setStations((ss) => sortStations([...ss, ...plan.newStations]));
            setGasTypes((gs) => [...gs, ...plan.newGasTypes]);
            setCars((cs) => [...cs, ...plan.newCars]);
            setPurchases((ps) => [...ps, ...plan.purchases]);
          },
        ),
    }),
    [ready, fatalError, cars, purchases, gasTypes, stations, meta, derived, toast, dismissToast, notify, run],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
