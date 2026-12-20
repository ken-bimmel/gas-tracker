import { normalizeState } from './constants';
import { computeCost, type Derived } from './calc';
import { drivingLabel, parseDrivingType, type Car, type GasType, type Purchase, type PurchaseInput } from './types';
import { validatePurchase } from './validate';

/* ---------- low-level RFC 4180 ---------- */

export function toCsv(rows: string[][]): string {
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const endRow = () => {
    row.push(field);
    field = '';
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === '') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else if (c === '\n') endRow();
    else field += c;
    i++;
  }
  if (field !== '' || row.length) endRow();
  return rows;
}

/* ---------- formula-injection guard ---------- */

/** Prefix risky text with an apostrophe so spreadsheets don't evaluate it. */
export function neutralize(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}
export function unneutralize(v: string): string {
  return /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v;
}

/* ---------- date helpers ---------- */

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO 8601 in local time with offset, e.g. 2026-12-06T10:49:00-05:00 */
export function localIso(iso: string): string {
  const d = new Date(iso);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
  );
}

const DT_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Parses ISO-ish date/times. No offset => local time. Date only => 12:00 local. */
export function parseDateTime(s: string): Date | null {
  const m = DT_RE.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, tz] = m;
  let date: Date;
  if (tz) {
    const off = tz === 'Z' ? 'Z' : tz.length === 5 ? `${tz.slice(0, 3)}:${tz.slice(3)}` : tz;
    date = new Date(`${y}-${mo}-${d}T${h ?? '12'}:${mi ?? '00'}:${sec ?? '00'}${off}`);
  } else {
    date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h ?? 12), Number(mi ?? 0), Number(sec ?? 0));
    if (date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null;
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

/* ---------- export ---------- */

export const CSV_HEADERS = [
  'Car',
  'Date and time',
  'Gallons',
  'Price per gallon',
  'Discount per gallon',
  'Flat discount',
  'Effective price per gallon',
  'Total cost',
  'Odometer',
  'Previous odometer',
  'Miles driven',
  'MPG',
  'Station brand',
  'Gas type',
  'Membership used',
  'Driving type',
  'State',
  'City',
] as const;

export function purchasesToCsv(
  cars: Car[],
  purchases: Purchase[],
  derived: Map<string, Derived>,
  gasTypes: GasType[] = [],
): string {
  const carName = new Map(cars.map((c) => [c.id, c.name]));
  const gasName = new Map(gasTypes.map((g) => [g.id, g.name]));
  const rows = purchases.map((p) => {
    const d = derived.get(p.id) ?? { ...computeCost(p), previousOdometer: null, miles: null, mpg: null };
    return [
      neutralize(carName.get(p.carId) ?? ''),
      localIso(p.purchasedAt),
      p.gallons.toFixed(3),
      p.pricePerGallon.toFixed(3),
      p.discountPerGallon.toFixed(3),
      p.flatDiscount.toFixed(2),
      d.effectivePrice.toFixed(3),
      (d.totalCents / 100).toFixed(2),
      String(p.odometer),
      d.previousOdometer == null ? '' : String(d.previousOdometer),
      d.miles == null ? '' : String(d.miles),
      d.mpg == null ? '' : d.mpg.toFixed(2),
      neutralize(p.stationBrand),
      neutralize((p.gasTypeId && gasName.get(p.gasTypeId)) || ''),
      p.membershipUsed ? 'Yes' : 'No',
      drivingLabel(p.drivingType),
      p.state,
      neutralize(p.city),
    ];
  });
  return toCsv([[...CSV_HEADERS], ...rows]);
}

/* ---------- import ---------- */

export interface ParsedCsvRow {
  /** 1-based line number in the file (header = 1). */
  line: number;
  carName: string;
  /** Blank when not specified. */
  gasTypeName: string;
  purchase?: Omit<PurchaseInput, 'carId' | 'gasTypeId'>;
  errors: string[];
}

export interface ParsedCsv {
  headerErrors: string[];
  rows: ParsedCsvRow[];
}

const REQUIRED = ['Car', 'Date and time', 'Gallons', 'Price per gallon', 'Odometer', 'Station brand', 'State'];

function num(s: string, label: string, errors: string[], opts: { required?: boolean; decimals: number }): number {
  const t = s.trim().replace(/^\$/, '').replace(/,/g, '');
  if (t === '') {
    if (opts.required) errors.push(`${label} is required.`);
    return 0;
  }
  const n = Number(t);
  if (!Number.isFinite(n)) {
    errors.push(`${label} "${s}" is not a number.`);
    return 0;
  }
  const f = 10 ** opts.decimals;
  return Math.round(n * f) / f;
}

function parseBool(s: string): boolean | null {
  const t = s.trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(t)) return true;
  if (['no', 'n', 'false', '0', ''].includes(t)) return false;
  return null;
}

export function parsePurchaseCsv(text: string): ParsedCsv {
  const table = parseCsv(text);
  if (table.length === 0) return { headerErrors: ['The file is empty.'], rows: [] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name.toLowerCase());
  const missing = REQUIRED.filter((h) => idx(h) < 0);
  if (missing.length) {
    return { headerErrors: [`Missing required column(s): ${missing.join(', ')}.`], rows: [] };
  }
  const get = (r: string[], name: string) => (idx(name) >= 0 ? (r[idx(name)] ?? '') : '');

  const rows: ParsedCsvRow[] = table.slice(1).map((r, i) => {
    const errors: string[] = [];
    const carName = unneutralize(get(r, 'Car')).trim();
    if (!carName) errors.push('Car is required.');
    const when = parseDateTime(get(r, 'Date and time'));
    if (!when) errors.push(`Date and time "${get(r, 'Date and time')}" is not a valid ISO date/time.`);
    const gallons = num(get(r, 'Gallons'), 'Gallons', errors, { required: true, decimals: 3 });
    const price = num(get(r, 'Price per gallon'), 'Price per gallon', errors, { required: true, decimals: 3 });
    const disc = num(get(r, 'Discount per gallon'), 'Discount per gallon', errors, { decimals: 3 });
    const flat = num(get(r, 'Flat discount'), 'Flat discount', errors, { decimals: 2 });
    const odometer = num(get(r, 'Odometer'), 'Odometer', errors, { required: true, decimals: 1 });
    const member = parseBool(get(r, 'Membership used'));
    if (member === null) errors.push(`Membership used "${get(r, 'Membership used')}" must be Yes or No.`);
    const drivingRaw = get(r, 'Driving type').trim();
    const driving = parseDrivingType(drivingRaw);
    if (drivingRaw && !driving) errors.push(`Driving type "${drivingRaw}" must be Highway, City, or Mixed.`);
    const st = normalizeState(get(r, 'State'));
    if (!st) errors.push(`State "${get(r, 'State')}" is not a US state or DC.`);

    const purchase: Omit<PurchaseInput, 'carId' | 'gasTypeId'> = {
      purchasedAt: when ? when.toISOString() : '',
      gallons,
      pricePerGallon: price,
      discountPerGallon: disc,
      flatDiscount: flat,
      odometer,
      stationBrand: unneutralize(get(r, 'Station brand')).trim(),
      membershipUsed: member === true,
      ...(driving ? { drivingType: driving } : {}),
      state: st ?? '',
      city: unneutralize(get(r, 'City')).trim(),
    };
    if (!errors.length) {
      // Reuse the shared rules (carId is checked separately).
      errors.push(...validatePurchase({ ...purchase, carId: 'x' }));
    }
    const gasTypeName = unneutralize(get(r, 'Gas type')).trim();
    return { line: i + 2, carName, gasTypeName, purchase: errors.length ? undefined : purchase, errors };
  });
  return { headerErrors: [], rows };
}
