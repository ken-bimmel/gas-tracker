import { useRef, useState } from 'react';
import { Alert, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { buildBackup, parseBackup } from '../domain/backup';
import { parsePurchaseCsv, type ParsedCsv } from '../domain/csv';
import { FULL_TANK_NOTE } from '../domain/constants';
import { downloadFile, todayStamp } from '../domain/download';
import type { Car, GasType, Purchase, Station } from '../domain/types';
import { useData } from '../state/DataContext';
import { ExportDialog } from './ExportDialog';
import { ImportCsvDialog } from './ImportCsvDialog';
import { ImportJsonDialog } from './ImportJsonDialog';

export function BackupView() {
  const { cars, purchases, gasTypes, stations, notify } = useData();
  const jsonInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [jsonPlan, setJsonPlan] = useState<{ cars: Car[]; purchases: Purchase[]; gasTypes?: GasType[]; stations?: Station[] } | null>(null);
  const [csvParsed, setCsvParsed] = useState<ParsedCsv | null>(null);
  const [error, setError] = useState('');

  async function readFile(file: File | undefined): Promise<string | null> {
    if (!file) return null;
    try {
      return await file.text();
    } catch {
      setError('Could not read that file.');
      return null;
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">Backup &amp; import</Typography>

      <Alert severity="warning">
        Your data lives only in this browser on this device. Clearing site data, using private browsing, or uninstalling the browser
        deletes it. Export a backup regularly.
      </Alert>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" component="h2">Full backup (JSON)</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            All cars (including archived), purchases, gas types, and your gas station list. Use it to back up or move your data to another device.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button
              variant="contained"
              onClick={() => {
                downloadFile(`gas-tracker-backup-${todayStamp()}.json`, buildBackup(cars, purchases, gasTypes, stations), 'application/json');
                notify('Backup downloaded.', 'success');
              }}
            >
              Download backup
            </Button>
            <Button variant="outlined" onClick={() => jsonInput.current?.click()}>Restore from backup…</Button>
            <input
              ref={jsonInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const text = await readFile(e.target.files?.[0]);
                e.target.value = '';
                if (text == null) return;
                try {
                  setError('');
                  setJsonPlan(parseBackup(text));
                } catch (err) {
                  setError(`Import failed, nothing was changed. ${err instanceof Error ? err.message : ''}`);
                }
              }}
            />
          </Stack>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" component="h2">Purchases (CSV)</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Export purchases to open in a spreadsheet, or import rows in the same format. Imports are previewed and validated
            before anything is saved.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button variant="contained" onClick={() => setExportingCsv(true)} disabled={purchases.length === 0}>Export CSV…</Button>
            <Button variant="outlined" onClick={() => csvInput.current?.click()}>Import CSV…</Button>
            <input
              ref={csvInput}
              type="file"
              accept="text/csv,.csv"
              hidden
              onChange={async (e) => {
                const text = await readFile(e.target.files?.[0]);
                e.target.value = '';
                if (text == null) return;
                setError('');
                setCsvParsed(parsePurchaseCsv(text));
              }}
            />
          </Stack>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" component="h2">About</Typography>
          <Typography variant="body2" sx={{ mt: 1 }}><b>Full tank assumption.</b> {FULL_TANK_NOTE}</Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            MPG = miles since the previous purchase ÷ gallons in this purchase. The previous odometer reading is inferred from your
            previous purchase for the same car (or the car’s starting odometer).
          </Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Units are US gallons, miles and US dollars. Nothing is sent over the network.
          </Typography>
        </CardContent>
      </Card>

      {exportingCsv && <ExportDialog onClose={() => setExportingCsv(false)} />}
      {jsonPlan && <ImportJsonDialog incoming={jsonPlan} onClose={() => setJsonPlan(null)} />}
      {csvParsed && <ImportCsvDialog parsed={csvParsed} onClose={() => setCsvParsed(null)} />}
    </Stack>
  );
}
