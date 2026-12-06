import { BRANDS } from './constants';
import { newId, type Station } from './types';

export const MAX_STATION_NAME = 40;

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The typical starting list; stable ids so backups from different devices merge. */
export const seedStations = (): Station[] =>
  BRANDS.map((name, i) => ({ id: `station-${slugify(name)}`, name, order: i }));

export const sortStations = (list: Station[]): Station[] => [...list].sort((a, b) => a.order - b.order);

/** Re-number 0..n-1 in current order. */
export const normalizeOrder = (list: Station[]): Station[] =>
  sortStations(list).map((s, i) => (s.order === i ? s : { ...s, order: i }));

/** Move a station up (-1) or down (+1). Returns the same list if it can't move. */
export function moveStation(list: Station[], id: string, delta: -1 | 1): Station[] {
  const sorted = normalizeOrder(list);
  const i = sorted.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= sorted.length) return list;
  const next = [...sorted];
  [next[i], next[j]] = [next[j], next[i]];
  return next.map((s, k) => ({ ...s, order: k }));
}

export function moveToTop(list: Station[], id: string): Station[] {
  const sorted = normalizeOrder(list);
  const hit = sorted.find((s) => s.id === id);
  if (!hit || sorted[0].id === id) return list;
  return [hit, ...sorted.filter((s) => s.id !== id)].map((s, k) => ({ ...s, order: k }));
}

/** Make `id` the only default (or clear the default when id is null). */
export function setDefaultStation(list: Station[], id: string | null): Station[] {
  return list.map((s) => {
    const { isDefault: _drop, ...rest } = s;
    return s.id === id ? { ...rest, isDefault: true } : rest;
  });
}

export const findStation = (list: Station[], name: string): Station | undefined =>
  list.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());

/** New stations (appended at the bottom) for any names not already in the list. */
export function appendMissing(existing: Station[], names: string[]): Station[] {
  const seen = new Set(existing.map((s) => s.name.toLowerCase()));
  let order = existing.reduce((m, s) => Math.max(m, s.order), -1) + 1;
  const out: Station[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ id: newId(), name, order: order++ });
  }
  return out;
}
