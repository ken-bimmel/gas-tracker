export const BRANDS = [
  '7-Eleven', 'BP', "Casey's", 'Chevron', 'Circle K', 'Costco', 'Exxon', 'Kroger', 'Marathon',
  'Mobil', 'Murphy USA', 'Phillips 66', "Sam's Club", 'Sheetz', 'Shell', 'Speedway', 'Sunoco',
  'Texaco', 'Valero', 'Wawa',
];

export const US_STATES: { code: string; name: string }[] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'],
  ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'],
  ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'],
  ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'],
  ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'],
  ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'],
  ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'],
  ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'],
  ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
].map(([code, name]) => ({ code, name }));

/** Seeded on first launch (stable ids so backups from different devices merge cleanly). */
export const DEFAULT_GAS_TYPES: { id: string; name: string }[] = [
  { id: 'gas-regular', name: 'Regular (87)' },
  { id: 'gas-midgrade', name: 'Mid-grade (89)' },
  { id: 'gas-premium', name: 'Premium (91-93)' },
  { id: 'gas-diesel', name: 'Diesel' },
  { id: 'gas-e85', name: 'E85 (flex fuel)' },
];

export const STATE_CODES = new Set(US_STATES.map((s) => s.code));

/** Accepts a 2-letter code or full name (any case); returns the code or null. */
export function normalizeState(input: string): string | null {
  const t = input.trim().toUpperCase();
  if (STATE_CODES.has(t)) return t;
  const hit = US_STATES.find((s) => s.name.toUpperCase() === t);
  return hit ? hit.code : null;
}

export const FULL_TANK_NOTE =
  'Mileage assumes you fill the tank completely at every fuel stop. Partial fill-ups will make MPG inaccurate.';
