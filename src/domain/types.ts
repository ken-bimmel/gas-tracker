export interface GasType {
  id: string;
  name: string;
}

/** A gas station brand in the user's ordered dropdown list. */
export interface Station {
  id: string;
  name: string;
  /** Position in the dropdown (0 = top). */
  order: number;
  /** At most one station is the default. */
  isDefault?: boolean;
}

export interface Car {
  id: string;
  name: string;
  make?: string;
  model?: string;
  year?: number;
  initialOdometer?: number;
  /** Gas type pre-selected on new purchases for this car. */
  defaultGasTypeId?: string;
  archived: boolean;
  archivedAt?: string;
  createdAt: string;
}

export type DrivingType = 'highway' | 'city' | 'mixed';
export const DRIVING_TYPES: { value: DrivingType; label: string }[] = [
  { value: 'highway', label: 'Highway' },
  { value: 'city', label: 'City' },
  { value: 'mixed', label: 'Mixed' },
];
export const drivingLabel = (d: DrivingType | undefined): string =>
  DRIVING_TYPES.find((x) => x.value === d)?.label ?? '';
export const parseDrivingType = (s: string): DrivingType | null =>
  DRIVING_TYPES.find((x) => x.value === s.trim().toLowerCase())?.value ?? null;

export interface Purchase {
  id: string;
  carId: string;
  /** ISO 8601 UTC timestamp of the purchase. */
  purchasedAt: string;
  gallons: number;
  /** Pre-discount price per gallon, USD. */
  pricePerGallon: number;
  discountPerGallon: number;
  flatDiscount: number;
  odometer: number;
  stationBrand: string;
  /** Optional; unset means "not specified" (e.g. records created before gas types existed). */
  gasTypeId?: string;
  membershipUsed: boolean;
  /** Required on new records; unset for records created before this field existed. */
  drivingType?: DrivingType;
  /** Two-letter US state / DC code. */
  state: string;
  city: string;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseInput = Omit<Purchase, 'id' | 'createdAt' | 'updatedAt'>;

export interface Meta {
  lastCarId?: string;
  lastState?: string;
  lastCity?: string;
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
