import { useMemo, useState } from 'react';
import {
  Alert, Checkbox, Chip, FormControlLabel, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import type { ParsedCsv } from '../domain/csv';
import { planCsvImport } from '../domain/importPlan';
import { useData } from '../state/DataContext';
import { ConfirmDialog } from './ConfirmDialog';

export function ImportCsvDialog({ parsed, onClose }: { parsed: ParsedCsv; onClose: () => void }) {
  const { cars, purchases, gasTypes, stations, importCsv, notify } = useData();
  const [createMissing, setCreateMissing] = useState(true);
  const [includeDupes, setIncludeDupes] = useState(false);
  const [busy, setBusy] = useState(false);

  const plan = useMemo(
    () => planCsvImport(parsed.rows, cars, purchases, { createMissingCars: createMissing, includeDuplicates: includeDupes }, gasTypes, stations),
    [parsed, cars, purchases, gasTypes, stations, createMissing, includeDupes],
  );
  const count = (s: string) => plan.items.filter((i) => i.status === s).length;
  const errors = count('error');
  const dupes = plan.items.filter((i) => i.status === 'duplicate' && !i.willImport).length;
  const n = plan.purchases.length;

  if (parsed.headerErrors.length) {
    return (
      <ConfirmDialog open title="Can’t import this CSV" confirmLabel="Close" cancelLabel="Cancel" onCancel={onClose} onConfirm={onClose}>
        {parsed.headerErrors.map((e) => (
          <Alert severity="error" key={e}>{e}</Alert>
        ))}
      </ConfirmDialog>
    );
  }

  return (
    <ConfirmDialog
      open
      title="Import purchases from CSV"
      confirmLabel={`Import ${n} purchase${n === 1 ? '' : 's'}`}
      busy={busy || n === 0}
      onCancel={onClose}
      onConfirm={async () => {
        setBusy(true);
        const ok = await importCsv(plan);
        setBusy(false);
        if (ok) {
          notify(`Imported ${n} purchase${n === 1 ? '' : 's'}${plan.newCars.length ? ` and created ${plan.newCars.length} car(s)` : ''}.`, 'success');
          onClose();
        }
      }}
    >
      <Stack spacing={2}>
        <Typography>
          {parsed.rows.length} row(s) found: <b>{n}</b> will be imported, <b>{dupes}</b> skipped as possible duplicates,{' '}
          <b>{errors}</b> with errors. Nothing is saved until you confirm. Previous odometer, miles, MPG and totals are recalculated.
        </Typography>
        {plan.newGasTypes.length > 0 && (
          <Alert severity="info">New gas type(s) will also be created: {plan.newGasTypes.map((g) => g.name).join(', ')}.</Alert>
        )}
        {plan.newStations.length > 0 && (
          <Alert severity="info">New gas station(s) will be added to the bottom of your list: {plan.newStations.map((s) => s.name).join(', ')}.</Alert>
        )}
        {plan.missingCars.length > 0 && (
          <FormControlLabel
            control={<Checkbox checked={createMissing} onChange={(e) => setCreateMissing(e.target.checked)} />}
            label={`Create missing car(s): ${plan.missingCars.join(', ')}`}
          />
        )}
        {(dupes > 0 || includeDupes) && (
          <FormControlLabel
            control={<Checkbox checked={includeDupes} onChange={(e) => setIncludeDupes(e.target.checked)} />}
            label="Import possible duplicates anyway"
          />
        )}
        <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 320 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Line</TableCell>
                <TableCell>Car</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Details</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {plan.items.slice(0, 500).map((i) => (
                <TableRow key={i.row.line}>
                  <TableCell>{i.row.line}</TableCell>
                  <TableCell>{i.row.carName}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={i.willImport ? (i.status === 'duplicate' ? 'Import (dup)' : 'Import') : i.status === 'error' ? 'Error' : 'Skip'}
                      color={i.status === 'error' ? 'error' : i.status === 'duplicate' ? 'warning' : 'success'}
                    />
                  </TableCell>
                  <TableCell>{i.messages.join(' ')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        {plan.items.length > 500 && <Typography variant="caption">Showing the first 500 rows.</Typography>}
      </Stack>
    </ConfirmDialog>
  );
}
