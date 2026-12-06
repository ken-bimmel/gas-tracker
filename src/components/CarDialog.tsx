import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, useMediaQuery, useTheme } from '@mui/material';
import { parseDecimal } from '../domain/validate';
import { newId, type Car } from '../domain/types';
import { useData } from '../state/DataContext';

interface Props {
  car?: Car;
  intro?: string;
  onClose: () => void;
  onSaved?: (car: Car) => void;
}

export function CarDialog({ car, intro, onClose, onSaved }: Props) {
  const { cars, gasTypes, saveCar } = useData();
  const theme = useTheme();
  const small = useMediaQuery(theme.breakpoints.down('sm'));
  const [name, setName] = useState(car?.name ?? '');
  const [make, setMake] = useState(car?.make ?? '');
  const [model, setModel] = useState(car?.model ?? '');
  const [year, setYear] = useState(car?.year != null ? String(car.year) : '');
  const [initOdo, setInitOdo] = useState(car?.initialOdometer != null ? String(car.initialOdometer) : '');
  const [defaultGas, setDefaultGas] = useState(car?.defaultGasTypeId ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const nameError = !trimmed
    ? 'Name is required.'
    : cars.some((c) => c.id !== car?.id && c.name.toLowerCase() === trimmed.toLowerCase())
      ? 'Another car already has this name.'
      : '';
  const yearNum = year.trim() === '' ? undefined : /^\d{4}$/.test(year.trim()) ? Number(year) : null;
  const yearError = yearNum === null ? 'Enter a 4-digit year.' : '';
  const odoNum = initOdo.trim() === '' ? undefined : parseDecimal(initOdo, 1);
  const odoError = odoNum === null ? 'Enter a number (at most one decimal).' : '';

  async function submit() {
    setSubmitted(true);
    if (nameError || yearError || odoError) return;
    const next: Car = {
      id: car?.id ?? newId(),
      name: trimmed,
      archived: car?.archived ?? false,
      createdAt: car?.createdAt ?? new Date().toISOString(),
    };
    if (car?.archivedAt) next.archivedAt = car.archivedAt;
    if (make.trim()) next.make = make.trim();
    if (model.trim()) next.model = model.trim();
    if (yearNum != null) next.year = yearNum;
    if (odoNum != null) next.initialOdometer = odoNum;
    if (defaultGas) next.defaultGasTypeId = defaultGas;
    setBusy(true);
    const ok = await saveCar(next);
    setBusy(false);
    if (ok) {
      onClose();
      onSaved?.(next);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={small}>
      <DialogTitle>{car ? 'Edit car' : 'Add a car'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {intro && <span>{intro}</span>}
          <TextField
            label="Name"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={submitted && !!nameError}
            helperText={submitted && nameError ? nameError : 'For example “Civic” or “Work truck”.'}
          />
          <Stack direction="row" spacing={2}>
            <TextField label="Make" value={make} onChange={(e) => setMake(e.target.value)} />
            <TextField label="Model" value={model} onChange={(e) => setModel(e.target.value)} />
          </Stack>
          <TextField
            label="Year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }}
            error={!!yearError}
            helperText={yearError}
          />
          <TextField
            label="Starting odometer (optional)"
            value={initOdo}
            onChange={(e) => setInitOdo(e.target.value)}
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
            error={!!odoError}
            helperText={odoError || 'Lets your first fill-up calculate miles and MPG.'}
          />
          <TextField
            select
            label="Default gas type"
            value={defaultGas}
            onChange={(e) => setDefaultGas(e.target.value)}
            helperText="Pre-selected on new purchases for this car. You can still change it per purchase."
            slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
          >
            <option value="">None</option>
            {gasTypes.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={busy}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
