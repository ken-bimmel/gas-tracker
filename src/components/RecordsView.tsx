import { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Collapse, FormControlLabel, IconButton, MenuItem,
  Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow,
  TableSortLabel, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import FilterListIcon from '@mui/icons-material/FilterList';
import type { Dayjs } from 'dayjs';
import { analyzeChange } from '../domain/analysis';
import type { Derived } from '../domain/calc';
import { US_STATES } from '../domain/constants';
import { centsToUsd2, dateTime, gal, mpg, num, odo, place, usd2, usd3 } from '../domain/format';
import { DRIVING_TYPES, drivingLabel, type Car, type Purchase } from '../domain/types';
import { useData } from '../state/DataContext';
import { ConfirmDialog } from './ConfirmDialog';
import { ExportDialog } from './ExportDialog';
import { FullTankNote } from './FullTankNote';
import { ImpactList } from './ImpactList';
import { PurchaseDialog } from './PurchaseDialog';

interface Row {
  p: Purchase;
  d: Derived;
  car?: Car;
  carName: string;
  gasName: string;
  discounts: number;
}

type SortKey =
  | 'when' | 'car' | 'brand' | 'gas' | 'place' | 'gallons' | 'price' | 'discounts' | 'total' | 'odometer' | 'prev' | 'miles' | 'mpg' | 'member' | 'driving';

const COLUMNS: { key: SortKey; label: string; numeric?: boolean; get: (r: Row) => string | number | null; render: (r: Row) => string }[] = [
  { key: 'when', label: 'Date', get: (r) => Date.parse(r.p.purchasedAt), render: (r) => dateTime(r.p.purchasedAt) },
  { key: 'car', label: 'Car', get: (r) => r.carName.toLowerCase(), render: (r) => r.carName },
  { key: 'brand', label: 'Station', get: (r) => r.p.stationBrand.toLowerCase(), render: (r) => r.p.stationBrand },
  { key: 'gas', label: 'Gas type', get: (r) => r.gasName.toLowerCase(), render: (r) => r.gasName || '—' },
  { key: 'place', label: 'Location', get: (r) => `${r.p.state} ${r.p.city}`.toLowerCase(), render: (r) => place(r.p) },
  { key: 'gallons', label: 'Gallons', numeric: true, get: (r) => r.p.gallons, render: (r) => gal(r.p.gallons) },
  { key: 'price', label: 'Price/gal', numeric: true, get: (r) => r.p.pricePerGallon, render: (r) => usd3(r.p.pricePerGallon) },
  {
    key: 'discounts', label: 'Discounts', numeric: true, get: (r) => r.discounts,
    render: (r) =>
      [r.p.discountPerGallon ? `${usd3(r.p.discountPerGallon)}/gal` : '', r.p.flatDiscount ? `${usd2(r.p.flatDiscount)} flat` : '']
        .filter(Boolean).join(' + ') || '—',
  },
  { key: 'total', label: 'Total', numeric: true, get: (r) => r.d.totalCents, render: (r) => centsToUsd2(r.d.totalCents) },
  { key: 'odometer', label: 'Odometer', numeric: true, get: (r) => r.p.odometer, render: (r) => odo(r.p.odometer) },
  { key: 'prev', label: 'Prev. odometer', numeric: true, get: (r) => r.d.previousOdometer, render: (r) => odo(r.d.previousOdometer) },
  { key: 'miles', label: 'Miles', numeric: true, get: (r) => r.d.miles, render: (r) => odo(r.d.miles) },
  { key: 'mpg', label: 'MPG', numeric: true, get: (r) => r.d.mpg, render: (r) => mpg(r.d.mpg) },
  { key: 'driving', label: 'Driving', get: (r) => drivingLabel(r.p.drivingType).toLowerCase(), render: (r) => drivingLabel(r.p.drivingType) || '—' },
  { key: 'member', label: 'Member', get: (r) => (r.p.membershipUsed ? 1 : 0), render: (r) => (r.p.membershipUsed ? 'Yes' : 'No') },
];

function compare(a: string | number | null, b: string | number | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1; // nulls always last
  if (b == null) return -1;
  return typeof a === 'string' || typeof b === 'string' ? String(a).localeCompare(String(b)) : a - b;
}

export function RecordsView({ onAdd }: { onAdd: () => void }) {
  const { cars, purchases, gasTypes, stations, derived, deletePurchase, notify } = useData();
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));

  const [showFilters, setShowFilters] = useState(false);
  const [carIds, setCarIds] = useState<string[]>([]);
  const [includeArchived, setIncludeArchived] = useState(true);
  const [from, setFrom] = useState<Dayjs | null>(null);
  const [to, setTo] = useState<Dayjs | null>(null);
  const [brand, setBrand] = useState('');
  const [state, setState] = useState('');
  const [gasFilter, setGasFilter] = useState('');
  const [membership, setMembership] = useState<'all' | 'yes' | 'no'>('all');
  const [drivingFilter, setDrivingFilter] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('when');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(25);
  const [editing, setEditing] = useState<Purchase | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [exporting, setExporting] = useState(false);

  const carById = useMemo(() => new Map(cars.map((c) => [c.id, c])), [cars]);
  const gasById = useMemo(() => new Map(gasTypes.map((g) => [g.id, g.name])), [gasTypes]);
  const brands = useMemo(
    () => [...new Set([...stations.map((s) => s.name), ...purchases.map((p) => p.stationBrand)])].sort((a, b) => a.localeCompare(b)),
    [stations, purchases],
  );

  const rows: Row[] = useMemo(
    () =>
      purchases.flatMap((p) => {
        const d = derived.get(p.id);
        if (!d) return [];
        const car = carById.get(p.carId);
        return [{ p, d, car, carName: car?.name ?? '(deleted car)', gasName: (p.gasTypeId && gasById.get(p.gasTypeId)) || '', discounts: d.savingsCents }];
      }),
    [purchases, derived, carById, gasById],
  );

  const filtered = useMemo(() => {
    const fromMs = from ? from.startOf('day').valueOf() : -Infinity;
    const toMs = to ? to.endOf('day').valueOf() : Infinity;
    const list = rows.filter((r) => {
      if (carIds.length && !carIds.includes(r.p.carId)) return false;
      if (!includeArchived && r.car?.archived) return false;
      const t = Date.parse(r.p.purchasedAt);
      if (t < fromMs || t > toMs) return false;
      if (brand && r.p.stationBrand !== brand) return false;
      if (state && r.p.state !== state) return false;
      if (gasFilter === '__none__' ? !!r.gasName : gasFilter && r.p.gasTypeId !== gasFilter) return false;
      if (drivingFilter === '__none__' ? !!r.p.drivingType : drivingFilter && r.p.drivingType !== drivingFilter) return false;
      if (membership === 'yes' && !r.p.membershipUsed) return false;
      if (membership === 'no' && r.p.membershipUsed) return false;
      return true;
    });
    const col = COLUMNS.find((c) => c.key === sortKey)!;
    const sign = dir === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      // keep nulls last in either direction
      if (x == null || y == null) return compare(x, y);
      return sign * compare(x, y) || Date.parse(b.p.purchasedAt) - Date.parse(a.p.purchasedAt);
    });
  }, [rows, carIds, includeArchived, from, to, brand, state, gasFilter, drivingFilter, membership, sortKey, dir]);

  const stats = useMemo(() => {
    let gallons = 0, cents = 0, savings = 0, milesSum = 0, galForMpg = 0, centsForMiles = 0;
    for (const r of filtered) {
      gallons += r.p.gallons;
      cents += r.d.totalCents;
      savings += r.d.savingsCents;
      if (r.d.miles != null) {
        milesSum += r.d.miles;
        galForMpg += r.p.gallons;
        centsForMiles += r.d.totalCents;
      }
    }
    return {
      count: filtered.length,
      gallons,
      cents,
      savings,
      mpg: galForMpg > 0 ? milesSum / galForMpg : null,
      perGallon: gallons > 0 ? cents / 100 / gallons : null,
      perMile: milesSum > 0 ? centsForMiles / 100 / milesSum : null,
    };
  }, [filtered]);

  const activeFilters = [carIds.length > 0, !includeArchived, !!from, !!to, !!brand, !!state, !!gasFilter, !!drivingFilter, membership !== 'all'].filter(Boolean).length;
  const pageRows = filtered.slice(page * perPage, page * perPage + perPage);
  const safePage = Math.min(page, Math.max(0, Math.ceil(filtered.length / perPage) - 1));
  if (safePage !== page) setPage(safePage);

  const deleteImpact = useMemo(
    () => (deleting ? analyzeChange(cars, purchases, purchases.filter((p) => p.id !== deleting.p.id)).impacts : []),
    [deleting, cars, purchases],
  );

  function clearFilters() {
    setCarIds([]); setIncludeArchived(true); setFrom(null); setTo(null); setBrand(''); setState(''); setGasFilter(''); setDrivingFilter(''); setMembership('all'); setPage(0);
  }
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  if (purchases.length === 0) {
    return (
      <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
        <Typography variant="h5" component="h1">Records</Typography>
        <Alert severity="info" sx={{ width: '100%' }}>
          {cars.length === 0
            ? 'No fuel purchases yet. Add a car, then record your first fill-up.'
            : 'No fuel purchases yet. Record your first fill-up to start tracking mileage and cost.'}
        </Alert>
        <Button variant="contained" onClick={onAdd}>{cars.length === 0 ? 'Add a car and first purchase' : 'Add first purchase'}</Button>
        <FullTankNote />
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
        <Typography variant="h5" component="h1">Records</Typography>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button variant={activeFilters ? 'contained' : 'outlined'} startIcon={<FilterListIcon />} onClick={() => setShowFilters((s) => !s)}>
            Filters{activeFilters ? ` (${activeFilters})` : ''}
          </Button>
          <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => setExporting(true)}>CSV</Button>
        </Stack>
      </Stack>

      <Collapse in={showFilters} unmountOnExit>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
            <TextField
              select label="Cars" value={carIds}
              onChange={(e) => resetPage(setCarIds)(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[]))}
              slotProps={{ select: { multiple: true, renderValue: (v) => ((v as string[]).length ? (v as string[]).map((id) => carById.get(id)?.name).join(', ') : 'All cars'), displayEmpty: true } }}
            >
              {cars.map((c) => (
                <MenuItem key={c.id} value={c.id}>{c.name}{c.archived ? ' (archived)' : ''}</MenuItem>
              ))}
            </TextField>
            <DatePicker label="From" value={from} onChange={resetPage(setFrom)} slotProps={{ textField: { fullWidth: true }, field: { clearable: true } }} />
            <DatePicker label="To" value={to} onChange={resetPage(setTo)} slotProps={{ textField: { fullWidth: true }, field: { clearable: true } }} />
            <TextField select label="Station" value={brand} onChange={(e) => resetPage(setBrand)(e.target.value)} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
              <option value="">All</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </TextField>
            <TextField select label="State" value={state} onChange={(e) => resetPage(setState)(e.target.value)} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
              <option value="">All</option>
              {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </TextField>
            <TextField select label="Gas type" value={gasFilter} onChange={(e) => resetPage(setGasFilter)(e.target.value)} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
              <option value="">All</option>
              {gasTypes.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              <option value="__none__">Not specified</option>
            </TextField>
            <TextField select label="Driving type" value={drivingFilter} onChange={(e) => resetPage(setDrivingFilter)(e.target.value)} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
              <option value="">All</option>
              {DRIVING_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              <option value="__none__">Not specified</option>
            </TextField>
            <TextField select label="Membership used" value={membership} onChange={(e) => resetPage(setMembership)(e.target.value as typeof membership)} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
              <option value="all">Any</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </TextField>
            <FormControlLabel control={<Checkbox checked={includeArchived} onChange={(e) => resetPage(setIncludeArchived)(e.target.checked)} />} label="Include archived cars" />
            <Box><Button onClick={clearFilters} disabled={!activeFilters}>Clear filters</Button></Box>
          </Box>
        </Paper>
      </Collapse>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)', lg: 'repeat(7, 1fr)' } }}>
          <Stat label="Records" value={num(stats.count)} />
          <Stat label="Total gallons" value={num(stats.gallons, 3)} />
          <Stat label="Total spend" value={centsToUsd2(stats.cents)} />
          <Stat label="Total savings" value={centsToUsd2(stats.savings)} />
          <Stat label="Average MPG" value={mpg(stats.mpg)} />
          <Stat label="Avg cost/gallon" value={usd3(stats.perGallon)} />
          <Stat label="Avg cost/mile" value={usd3(stats.perMile)} />
        </Box>
        <FullTankNote sx={{ mt: 1.5 }} />
      </Paper>

      {filtered.length === 0 ? (
        <Alert severity="info" action={<Button color="inherit" size="small" onClick={clearFilters}>Clear filters</Button>}>
          No records match the current filters.
        </Alert>
      ) : mobile ? (
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1}>
            <TextField select size="small" label="Sort by" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} slotProps={{ select: { native: true } }}>
              {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </TextField>
            <Button variant="outlined" onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))} sx={{ minWidth: 100 }}>
              {dir === 'asc' ? 'Ascending' : 'Descending'}
            </Button>
          </Stack>
          {pageRows.map((r) => (
            <Card key={r.p.id} variant="outlined">
              <CardContent sx={{ '&:last-child': { pb: 2 } }}>
                <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
                  <Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{centsToUsd2(r.d.totalCents)}</Typography>
                    <Typography variant="body2" color="text.secondary">{dateTime(r.p.purchasedAt)}</Typography>
                  </Box>
                  <Chip size="small" label={r.carName} color={r.car?.archived ? 'default' : 'primary'} variant="outlined" />
                </Stack>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {r.p.stationBrand}{r.gasName ? ` (${r.gasName})` : ''} · {place(r.p)}{r.p.drivingType ? ` · ${drivingLabel(r.p.drivingType)}` : ''}{r.p.membershipUsed ? ' · Member' : ''}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {gal(r.p.gallons)} gal @ {usd3(r.p.pricePerGallon)}
                  {r.d.savingsCents > 0 ? ` · saved ${centsToUsd2(r.d.savingsCents)}` : ''}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Odometer {odo(r.p.odometer)} (prev {odo(r.d.previousOdometer)}) · {odo(r.d.miles)} mi ·{' '}
                  <b>{mpg(r.d.mpg)} MPG</b>
                </Typography>
                {r.d.anomaly && <Typography variant="caption" color="warning.main">Odometer lower than previous reading.</Typography>}
                <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
                  <IconButton aria-label="Edit purchase" onClick={() => setEditing(r.p)}><EditIcon /></IconButton>
                  <IconButton aria-label="Delete purchase" onClick={() => setDeleting(r)}><DeleteIcon /></IconButton>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Fuel purchases">
            <TableHead>
              <TableRow>
                {COLUMNS.map((c) => (
                  <TableCell key={c.key} align={c.numeric ? 'right' : 'left'} sortDirection={sortKey === c.key ? dir : false} sx={{ whiteSpace: 'nowrap' }}>
                    <TableSortLabel
                      active={sortKey === c.key}
                      direction={sortKey === c.key ? dir : 'asc'}
                      onClick={() => {
                        if (sortKey === c.key) setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        else { setSortKey(c.key); setDir(c.numeric || c.key === 'when' ? 'desc' : 'asc'); }
                      }}
                    >
                      {c.label}
                    </TableSortLabel>
                  </TableCell>
                ))}
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {pageRows.map((r) => (
                <TableRow key={r.p.id} hover>
                  {COLUMNS.map((c) => (
                    <TableCell key={c.key} align={c.numeric ? 'right' : 'left'} sx={{ whiteSpace: 'nowrap' }}>
                      {c.render(r)}
                      {c.key === 'odometer' && r.d.anomaly && (
                        <Tooltip title="Lower than the previous reading; mileage skipped"><span> ⚠️</span></Tooltip>
                      )}
                    </TableCell>
                  ))}
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <IconButton size="small" aria-label="Edit purchase" onClick={() => setEditing(r.p)}><EditIcon fontSize="small" /></IconButton>
                    <IconButton size="small" aria-label="Delete purchase" onClick={() => setDeleting(r)}><DeleteIcon fontSize="small" /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {filtered.length > 0 && (
        <TablePagination
          component="div"
          count={filtered.length}
          page={safePage}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={perPage}
          onRowsPerPageChange={(e) => { setPerPage(Number(e.target.value)); setPage(0); }}
          rowsPerPageOptions={[10, 25, 50, 100]}
        />
      )}

      {editing && <PurchaseDialog editing={editing} onClose={() => setEditing(null)} />}
      {exporting && <ExportDialog filtered={filtered.map((r) => r.p)} onClose={() => setExporting(false)} />}

      <ConfirmDialog
        open={!!deleting}
        title="Delete this purchase?"
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const r = deleting!;
          setDeleting(null);
          if (await deletePurchase(r.p.id)) notify('Purchase deleted.', 'success');
        }}
      >
        {deleting && (
          <Stack spacing={2}>
            <Typography>
              {dateTime(deleting.p.purchasedAt)} · {deleting.carName} · {centsToUsd2(deleting.d.totalCents)}
            </Typography>
            {deleteImpact.length > 0 && (
              <Alert severity="warning" icon={false}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>Deleting changes the mileage of other records</Typography>
                <ImpactList impacts={deleteImpact} />
              </Alert>
            )}
          </Stack>
        )}
      </ConfirmDialog>
    </Stack>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{label}</Typography>
      <Typography variant="h6" component="p" sx={{ lineHeight: 1.2 }}>{value}</Typography>
    </Box>
  );
}
