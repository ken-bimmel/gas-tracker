import { useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, FormHelperText, FormLabel,
  InputAdornment, List, ListItem, ListItemText, Radio, RadioGroup, Stack, Switch, TextField, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import dayjs, { type Dayjs } from 'dayjs';
import { analyzeChange } from '../domain/analysis';
import { computeCost } from '../domain/calc';
import { US_STATES } from '../domain/constants';
import { newPurchaseDefaults } from '../domain/defaults';
import { findStation } from '../domain/stations';
import { findDuplicates } from '../domain/duplicates';
import { dateTime, gal, mpg, odo, usd2, usd3 } from '../domain/format';
import { DRIVING_TYPES, newId, parseDrivingType, type DrivingType, type Purchase, type PurchaseInput, type Station } from '../domain/types';
import { parseDecimal, validatePurchase } from '../domain/validate';
import { useData } from '../state/DataContext';
import { ConfirmDialog } from './ConfirmDialog';
import { FullTankNote } from './FullTankNote';
import { ImpactList } from './ImpactList';

const OTHER = '__other__';

interface Props {
  editing?: Purchase;
  onClose: () => void;
}

export function PurchaseDialog({ editing, onClose }: Props) {
  const { cars, purchases, gasTypes, stations, meta, savePurchase, updateMeta, notify } = useData();
  const theme = useTheme();
  const small = useMediaQuery(theme.breakpoints.down('sm'));

  // Cars that can receive purchases: active ones, plus the car of the purchase being edited.
  const selectable = cars.filter((c) => !c.archived || c.id === editing?.carId);

  // New purchases pre-fill station, state and city from the latest-dated record (any car).
  const [defaults] = useState(() => newPurchaseDefaults(purchases, stations));

  // Dropdown: the user's ordered station list, plus (when editing) the record's own brand if
  // it has since been removed from the list. "Other…" is always last.
  const brandNames = useMemo(() => {
    const names = stations.map((st) => st.name);
    const own = editing ? editing.stationBrand : defaults.stationBrand;
    if (own && !names.includes(own)) names.push(own);
    return names;
  }, [stations, editing, defaults]);

  const [carId, setCarId] = useState(() => {
    if (editing) return editing.carId;
    const last = selectable.find((c) => c.id === meta.lastCarId);
    return (last ?? selectable[0])?.id ?? '';
  });
  const [when, setWhen] = useState<Dayjs | null>(() => (editing ? dayjs(editing.purchasedAt) : dayjs()));
  const [gallons, setGallons] = useState(editing ? String(editing.gallons) : '');
  const [price, setPrice] = useState(editing ? editing.pricePerGallon.toFixed(3) : '');
  const [disc, setDisc] = useState(editing && editing.discountPerGallon ? editing.discountPerGallon.toFixed(3) : '');
  const [flat, setFlat] = useState(editing && editing.flatDiscount ? editing.flatDiscount.toFixed(2) : '');
  const [odometer, setOdometer] = useState(editing ? String(editing.odometer) : '');
  const [brandChoice, setBrandChoice] = useState(() =>
    editing ? editing.stationBrand : defaults.stationBrand,
  );
  const [customBrand, setCustomBrand] = useState('');
  const defaultGasFor = (id: string) => cars.find((c) => c.id === id)?.defaultGasTypeId ?? '';
  const [gasTypeId, setGasTypeId] = useState(editing ? (editing.gasTypeId ?? '') : defaultGasFor(carId));
  // Once the user picks a gas type themselves, changing the car no longer overwrites it.
  const [gasTouched, setGasTouched] = useState(!!editing);
  const [member, setMember] = useState(editing?.membershipUsed ?? false);
  const [state, setState] = useState(editing ? editing.state : defaults.state);
  const [city, setCity] = useState(editing ? editing.city : defaults.city);
  // Existing records from before this field existed may stay blank; new records must choose.
  const [driving, setDriving] = useState<DrivingType | ''>(editing ? (editing.drivingType ?? '') : 'city');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Purchase | null>(null);

  const brand = brandChoice === OTHER ? customBrand.trim() : brandChoice;

  const cities = useMemo(() => {
    const s = new Set<string>();
    for (const p of purchases) if (p.city && (!state || p.state === state)) s.add(p.city);
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [purchases, state]);

  const nums = {
    gallons: parseDecimal(gallons, 3),
    price: parseDecimal(price, 3),
    disc: disc.trim() === '' ? 0 : parseDecimal(disc, 3),
    flat: flat.trim() === '' ? 0 : parseDecimal(flat, 2),
    odometer: parseDecimal(odometer, 1),
  };

  const fieldErrors = {
    car: carId ? '' : 'Choose a car.',
    when: when && when.isValid() ? '' : 'Enter a valid date and time.',
    gallons: nums.gallons == null ? 'Enter gallons (up to 3 decimals).' : nums.gallons <= 0 ? 'Must be greater than 0.' : '',
    price: nums.price == null ? 'Enter a price (up to 3 decimals).' : '',
    disc:
      nums.disc == null
        ? 'Enter a number (up to 3 decimals).'
        : nums.price != null && nums.disc > nums.price
          ? 'Cannot exceed the price per gallon.'
          : '',
    flat: nums.flat == null ? 'Enter a dollar amount (up to 2 decimals).' : '',
    odometer: nums.odometer == null ? 'Enter the odometer reading.' : nums.odometer <= 0 ? 'Must be greater than 0.' : '',
    brand: !brandChoice ? 'Choose a station brand.' : !brand ? 'Enter the station brand.' : '',
    driving: driving || (editing && !editing.drivingType) ? '' : 'Choose highway, city, or mixed.',
    state: state ? '' : 'Choose a state.',
    city: '',
  };
  const hasErrors = Object.values(fieldErrors).some(Boolean);

  const candidate: Purchase | null = useMemo(() => {
    if (hasErrors || !when) return null;
    const input: PurchaseInput = {
      carId,
      purchasedAt: when.toDate().toISOString(),
      gallons: nums.gallons!,
      pricePerGallon: nums.price!,
      discountPerGallon: nums.disc!,
      flatDiscount: nums.flat!,
      odometer: nums.odometer!,
      stationBrand: brand,
      ...(gasTypeId ? { gasTypeId } : {}),
      membershipUsed: member,
      ...(driving ? { drivingType: driving } : {}),
      state,
      city: city.trim(),
    };
    if (validatePurchase(input).length) return null;
    const now = new Date().toISOString();
    return { ...input, id: editing?.id ?? newId(), createdAt: editing?.createdAt ?? now, updatedAt: now };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasErrors, when, carId, gallons, price, disc, flat, odometer, brand, gasTypeId, member, driving, state, city, editing]);

  const analysis = useMemo(() => {
    if (!candidate) return null;
    const before = purchases;
    const after = editing
      ? purchases.map((p) => (p.id === candidate.id ? candidate : p))
      : [...purchases, candidate];
    return analyzeChange(cars, before, after, candidate.id);
  }, [candidate, cars, purchases, editing]);

  // Live cost preview works as soon as the money fields are valid.
  const cost = useMemo(
    () =>
      nums.gallons && nums.gallons > 0 && nums.price != null && nums.disc != null && nums.flat != null && nums.disc <= nums.price
        ? computeCost({ gallons: nums.gallons, pricePerGallon: nums.price, discountPerGallon: nums.disc, flatDiscount: nums.flat })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gallons, price, disc, flat],
  );

  const duplicates = useMemo(
    () => (candidate ? findDuplicates(candidate, purchases, editing?.id) : []),
    [candidate, purchases, editing],
  );

  async function persist(p: Purchase) {
    // "Other…" adds the typed brand to the bottom of the station list (unless it already exists).
    let record = p;
    const created: Station[] = [];
    if (brandChoice === OTHER) {
      const existing = findStation(stations, p.stationBrand);
      if (existing) record = { ...p, stationBrand: existing.name };
      else {
        const order = stations.reduce((m, st) => Math.max(m, st.order), -1) + 1;
        created.push({ id: newId(), name: p.stationBrand, order });
      }
    }
    setBusy(true);
    const ok = await savePurchase(record, created);
    setBusy(false);
    if (!ok) return;
    void updateMeta({ lastCarId: p.carId, lastState: p.state, lastCity: p.city });
    notify(
      `${editing ? 'Purchase updated.' : 'Purchase saved.'}${created.length ? ` “${created[0].name}” was added to your gas station list.` : ''}`,
      'success',
    );
    onClose();
  }

  function submit() {
    setSubmitted(true);
    if (!candidate || !analysis) return;
    const needsConfirm = analysis.anomalies.length > 0 || duplicates.length > 0 || analysis.impacts.length > 0;
    if (needsConfirm) setPending(candidate);
    else void persist(candidate);
  }

  const show = (k: keyof typeof fieldErrors) => (submitted ? fieldErrors[k] : '');
  const numberProps = (mode: 'decimal' | 'numeric' = 'decimal') => ({ htmlInput: { inputMode: mode } as const });
  const carName = cars.find((c) => c.id === carId)?.name;

  return (
    <>
      <Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={small} scroll="paper">
        <DialogTitle>{editing ? 'Edit purchase' : 'Add purchase'}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.5} sx={{ pt: 0.5 }}>
            <TextField
              select
              required
              label="Car"
              value={carId}
              onChange={(e) => {
                setCarId(e.target.value);
                if (!gasTouched) setGasTypeId(defaultGasFor(e.target.value));
              }}
              error={!!show('car')}
              helperText={show('car')}
              slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
            >
              {selectable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.archived ? ' (archived)' : ''}
                </option>
              ))}
            </TextField>

            <DateTimePicker
              label="Date and time"
              value={when}
              onChange={setWhen}
              disableFuture={false}
              slotProps={{
                textField: { required: true, fullWidth: true, error: !!show('when'), helperText: show('when') },
              }}
            />

            <Box>
              <TextField
                label="Total gallons"
                required
                value={gallons}
                onChange={(e) => setGallons(e.target.value)}
                error={!!show('gallons')}
                helperText={show('gallons')}
                slotProps={{ ...numberProps(), input: { endAdornment: <InputAdornment position="end">gal</InputAdornment> } }}
              />
              <FullTankNote sx={{ mt: 0.5 }} />
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Price per gallon"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                error={!!show('price')}
                helperText={show('price') || 'Before discounts'}
                slotProps={{ ...numberProps(), input: { startAdornment: <InputAdornment position="start">$</InputAdornment> } }}
              />
              <TextField
                label="Discount per gallon"
                value={disc}
                onChange={(e) => setDisc(e.target.value)}
                error={!!show('disc')}
                helperText={show('disc') || 'Optional'}
                slotProps={{ ...numberProps(), input: { startAdornment: <InputAdornment position="start">$</InputAdornment> } }}
              />
            </Stack>
            <TextField
              label="Flat discount"
              value={flat}
              onChange={(e) => setFlat(e.target.value)}
              error={!!show('flat')}
              helperText={show('flat') || 'Optional one-time amount off the total'}
              slotProps={{ ...numberProps(), input: { startAdornment: <InputAdornment position="start">$</InputAdornment> } }}
            />

            {cost && (
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }} aria-live="polite">
                <Stack direction="row" sx={{ gap: 3, flexWrap: "wrap" }}>
                  <Stat label="Effective price/gal" value={usd3(cost.effectivePrice)} />
                  <Stat label="Total cost" value={usd2(cost.totalCents / 100)} strong />
                  <Stat label="Savings" value={usd2(cost.savingsCents / 100)} />
                  <Stat label="Net cost/gal" value={usd3(cost.netPerGallon)} />
                </Stack>
              </Box>
            )}

            <TextField
              label="Odometer (current)"
              required
              value={odometer}
              onChange={(e) => setOdometer(e.target.value)}
              error={!!show('odometer')}
              helperText={show('odometer')}
              slotProps={{ ...numberProps(), input: { endAdornment: <InputAdornment position="end">mi</InputAdornment> } }}
            />
            {analysis?.derived && (
              <Typography variant="body2" color="text.secondary" aria-live="polite">
                Previous odometer: <b>{odo(analysis.derived.previousOdometer)}</b> · Miles driven:{' '}
                <b>{odo(analysis.derived.miles)}</b> · MPG: <b>{mpg(analysis.derived.mpg)}</b>
                {analysis.derived.previousOdometer == null && ' (first fill-up for this car)'}
              </Typography>
            )}
            {analysis?.anomalies.map((a) => (
              <Alert key={a.kind} severity="warning">
                {a.kind === 'lower-than-previous'
                  ? `This is lower than the previous reading of ${odo(a.other)}. Continue only if the odometer was replaced or reset; mileage for this record will be skipped.`
                  : `This is higher than the next reading of ${odo(a.other)} for ${carName}. Check the odometer or date.`}
              </Alert>
            ))}

            <TextField
              select
              required
              label="Station brand"
              value={brandChoice}
              onChange={(e) => setBrandChoice(e.target.value)}
              error={!!show('brand') && !brandChoice}
              helperText={!brandChoice ? show('brand') : ''}
              slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
            >
              <option value="" disabled>
                Select…
              </option>
              {brandNames.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              <option value={OTHER}>Other…</option>
            </TextField>
            {brandChoice === OTHER && (
              <TextField
                label="Other station brand"
                required
                autoFocus
                value={customBrand}
                onChange={(e) => setCustomBrand(e.target.value)}
                error={!!show('brand')}
                helperText={show('brand')}
              />
            )}

            <TextField
              select
              label="Gas type"
              value={gasTypeId}
              onChange={(e) => {
                setGasTypeId(e.target.value);
                setGasTouched(true);
              }}
              helperText={
                gasTypeId && gasTypeId === defaultGasFor(carId) ? `Default for ${carName}` : gasTypeId ? 'Different from this car’s default' : ''
              }
              slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
            >
              <option value="">Not specified</option>
              {gasTypes.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </TextField>

            <FormControlLabel
              control={<Switch checked={member} onChange={(e) => setMember(e.target.checked)} />}
              label="Membership used"
            />

            <FormControl required={!editing || !!editing.drivingType} error={!!show('driving')}>
              <FormLabel id="driving-label">Driving type</FormLabel>
              <RadioGroup
                row
                aria-labelledby="driving-label"
                value={driving}
                onChange={(e) => setDriving(parseDrivingType(e.target.value) ?? '')}
              >
                {DRIVING_TYPES.map((d) => (
                  <FormControlLabel
                    key={d.value}
                    value={d.value}
                    control={<Radio sx={{ p: 1.5 }} />}
                    label={d.label}
                    sx={{ minHeight: 44 }}
                  />
                ))}
              </RadioGroup>
              <FormHelperText>{show('driving') || 'Driving since the previous fill-up'}</FormHelperText>
            </FormControl>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                select
                required
                label="State"
                value={state}
                onChange={(e) => {
                  setState(e.target.value);
                  // A different state invalidates the pre-filled city (new purchases only).
                  if (!editing && e.target.value !== defaults.state) setCity('');
                }}
                error={!!show('state')}
                helperText={show('state')}
                slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
              >
                <option value="" disabled>
                  Select…
                </option>
                {US_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </TextField>
              <Autocomplete
                freeSolo
                fullWidth
                options={cities}
                inputValue={city}
                onInputChange={(_, v) => setCity(v)}
                renderInput={(params) => (
                  <TextField {...params} label="City" helperText="Optional" />
                )}
              />
            </Stack>

            {duplicates.length > 0 && (
              <Alert severity="warning">This looks like a possible duplicate of an existing record. You’ll be asked to confirm when saving.</Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="contained" onClick={submit} disabled={busy}>
            {editing ? 'Save changes' : 'Save purchase'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={!!pending}
        title="Please confirm"
        confirmLabel="Save anyway"
        cancelLabel="Go back"
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const p = pending;
          setPending(null);
          if (p) void persist(p);
        }}
      >
        <Stack spacing={2}>
          {analysis?.anomalies.map((a) => (
            <Alert key={a.kind} severity="warning">
              {a.kind === 'lower-than-previous'
                ? `The odometer (${odo(candidate?.odometer)}) is lower than the previous reading (${odo(a.other)}).`
                : `The odometer (${odo(candidate?.odometer)}) is higher than the next reading (${odo(a.other)}).`}
            </Alert>
          ))}
          {duplicates.length > 0 && (
            <Alert severity="warning">
              <Typography variant="body2">Possible duplicate of:</Typography>
              <List dense disablePadding>
                {duplicates.slice(0, 3).map((d) => (
                  <ListItem key={d.id} disableGutters>
                    <ListItemText
                      primary={`${dateTime(d.purchasedAt)} · ${[d.stationBrand, d.city].filter(Boolean).join(', ')}`}
                      secondary={`${gal(d.gallons)} gal · odometer ${odo(d.odometer)} · ${usd2(computeCost(d).totalCents / 100)}`}
                    />
                  </ListItem>
                ))}
              </List>
            </Alert>
          )}
          {analysis && analysis.impacts.length > 0 && (
            <Alert severity="info" icon={false}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                Saving changes the mileage of other records
              </Typography>
              <ImpactList impacts={analysis.impacts} />
            </Alert>
          )}
        </Stack>
      </ConfirmDialog>
    </>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
        {label}
      </Typography>
      <Typography variant="body1" sx={{ fontWeight: strong ? 700 : 500 }}>
        {value}
      </Typography>
    </Box>
  );
}
