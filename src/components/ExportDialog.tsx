import { useState } from 'react';
import { FormControl, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import { purchasesToCsv } from '../domain/csv';
import { downloadFile, slug, todayStamp } from '../domain/download';
import type { Purchase } from '../domain/types';
import { useData } from '../state/DataContext';
import { ConfirmDialog } from './ConfirmDialog';

interface Props {
  /** Purchases matching the active Records filters; omit when exporting from the Backup page. */
  filtered?: Purchase[];
  onClose: () => void;
}

export function ExportDialog({ filtered, onClose }: Props) {
  const { cars, purchases, gasTypes, derived, notify } = useData();
  const [scope, setScope] = useState<'filtered' | 'all' | 'car'>(filtered ? 'filtered' : 'all');
  const [carId, setCarId] = useState(cars[0]?.id ?? '');

  function doExport() {
    let list: Purchase[];
    let part = 'all';
    if (scope === 'filtered' && filtered) {
      list = filtered;
      const ids = new Set(filtered.map((p) => p.carId));
      if (ids.size === 1) part = slug(cars.find((c) => c.id === [...ids][0])?.name ?? 'car');
    } else if (scope === 'car') {
      list = purchases.filter((p) => p.carId === carId);
      part = slug(cars.find((c) => c.id === carId)?.name ?? 'car');
    } else list = purchases;
    list = [...list].sort((a, b) => Date.parse(a.purchasedAt) - Date.parse(b.purchasedAt));
    const csv = purchasesToCsv(cars, list, derived, gasTypes);
    downloadFile(`gas-tracker-${part}-${todayStamp()}.csv`, '﻿' + csv, 'text/csv;charset=utf-8');
    notify(`Exported ${list.length} record${list.length === 1 ? '' : 's'}.`, 'success');
    onClose();
  }

  return (
    <ConfirmDialog open title="Export CSV" confirmLabel="Download" onCancel={onClose} onConfirm={doExport}>
      <FormControl>
        <RadioGroup value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
          {filtered && (
            <FormControlLabel value="filtered" control={<Radio />} label={`Current filtered view (${filtered.length} records)`} />
          )}
          <FormControlLabel value="all" control={<Radio />} label={`All cars (${purchases.length} records)`} />
          <FormControlLabel value="car" control={<Radio />} label="A single car" disabled={cars.length === 0} />
        </RadioGroup>
      </FormControl>
      {scope === 'car' && (
        <TextField
          select
          label="Car"
          value={carId}
          onChange={(e) => setCarId(e.target.value)}
          sx={{ mt: 1 }}
          slotProps={{ select: { native: true } }}
        >
          {cars.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.archived ? ' (archived)' : ''}
            </option>
          ))}
        </TextField>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
        Previous odometer, miles, MPG and cost columns are calculated from your full history.
      </Typography>
    </ConfirmDialog>
  );
}
