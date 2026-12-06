import { useMemo, useState } from 'react';
import { Alert, FormControlLabel, Radio, RadioGroup, Stack, Typography } from '@mui/material';
import { planMerge } from '../domain/backup';
import type { Car, GasType, Purchase, Station } from '../domain/types';
import { useData } from '../state/DataContext';
import { ConfirmDialog } from './ConfirmDialog';

interface Props {
  incoming: { cars: Car[]; purchases: Purchase[]; gasTypes?: GasType[]; stations?: Station[] };
  onClose: () => void;
}

export function ImportJsonDialog({ incoming, onClose }: Props) {
  const { cars, purchases, gasTypes, stations, importBackup, notify } = useData();
  const [mode, setMode] = useState<'merge' | 'replace'>(cars.length || purchases.length ? 'merge' : 'replace');
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => planMerge(cars, purchases, incoming, gasTypes, stations), [cars, purchases, incoming, gasTypes, stations]);
  const archived = incoming.cars.filter((c) => c.archived).length;

  return (
    <ConfirmDialog
      open
      title="Restore from backup"
      confirmLabel={mode === 'replace' ? 'Replace all data' : 'Merge'}
      destructive={mode === 'replace'}
      busy={busy}
      onCancel={onClose}
      onConfirm={async () => {
        setBusy(true);
        const ok = await importBackup(incoming, mode);
        setBusy(false);
        if (ok) {
          notify(
            mode === 'replace'
              ? `Restored ${incoming.cars.length} cars and ${incoming.purchases.length} purchases.`
              : `Merged ${plan.cars.length} new cars and ${plan.purchases.length} new purchases.`,
            'success',
          );
          onClose();
        }
      }}
    >
      <Stack spacing={2}>
        <Typography>
          This backup contains <b>{incoming.cars.length}</b> car{incoming.cars.length === 1 ? '' : 's'}
          {archived ? ` (${archived} archived)` : ''} and <b>{incoming.purchases.length}</b> purchase
          {incoming.purchases.length === 1 ? '' : 's'}.
        </Typography>
        <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <FormControlLabel
            value="merge"
            control={<Radio />}
            label={`Merge: add ${plan.cars.length} new car(s), ${plan.purchases.length} new purchase(s)${plan.gasTypes.length ? ` and ${plan.gasTypes.length} new gas type(s)` : ''}; skip ${plan.skippedPurchases} already present`}
          />
          <FormControlLabel value="replace" control={<Radio />} label="Replace: delete everything currently in this browser first" />
        </RadioGroup>
        {mode === 'replace' && (cars.length > 0 || purchases.length > 0) && (
          <Alert severity="warning">
            This permanently deletes your current {cars.length} car(s) and {purchases.length} purchase(s). Export a backup first if you
            might need them.
          </Alert>
        )}
      </Stack>
    </ConfirmDialog>
  );
}
