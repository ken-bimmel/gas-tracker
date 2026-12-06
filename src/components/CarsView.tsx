import { useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Divider, IconButton, Stack, Tooltip, Typography,
} from '@mui/material';
import ArchiveIcon from '@mui/icons-material/Archive';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import UnarchiveIcon from '@mui/icons-material/Unarchive';
import AddIcon from '@mui/icons-material/Add';
import { odo } from '../domain/format';
import type { Car } from '../domain/types';
import { useData } from '../state/DataContext';
import { CarDialog } from './CarDialog';
import { ConfirmDialog } from './ConfirmDialog';

export function CarsView() {
  const { cars, purchases, gasTypes, setCarArchived, deleteCar, notify } = useData();
  const [editing, setEditing] = useState<Car | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Car | null>(null);

  const count = (id: string) => purchases.filter((p) => p.carId === id).length;
  const sorted = [...cars].sort((a, b) => a.name.localeCompare(b.name));
  const active = sorted.filter((c) => !c.archived);
  const archived = sorted.filter((c) => c.archived);
  const deletingCount = deleting ? count(deleting.id) : 0;

  const renderCar = (c: Car) => (
    <Card key={c.id} variant="outlined">
      <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 1, '&:last-child': { pb: 2 } }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" noWrap sx={{ fontWeight: 600 }}>
            {c.name}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {[c.year, c.make, c.model].filter(Boolean).join(' ') || 'No details'} · {count(c.id)} purchase
            {count(c.id) === 1 ? '' : 's'}
            {c.initialOdometer != null && ` · starts at ${odo(c.initialOdometer)} mi`}
            {c.defaultGasTypeId && ` · ${gasTypes.find((g) => g.id === c.defaultGasTypeId)?.name ?? ''}`}
          </Typography>
        </Box>
        {c.archived && <Chip size="small" label="Archived" />}
        <Tooltip title="Edit">
          <IconButton aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
            <EditIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title={c.archived ? 'Restore' : 'Archive'}>
          <IconButton
            aria-label={`${c.archived ? 'Restore' : 'Archive'} ${c.name}`}
            onClick={async () => {
              if (await setCarArchived(c.id, !c.archived)) notify(c.archived ? `${c.name} restored.` : `${c.name} archived.`, 'success');
            }}
          >
            {c.archived ? <UnarchiveIcon /> : <ArchiveIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip title="Delete">
          <IconButton aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}>
            <DeleteIcon />
          </IconButton>
        </Tooltip>
      </CardContent>
    </Card>
  );

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography variant="h5" component="h1">
          Cars
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing('new')}>
          Add car
        </Button>
      </Stack>

      {cars.length === 0 && <Alert severity="info">Add your first car to start recording fuel purchases.</Alert>}
      {active.map(renderCar)}

      {archived.length > 0 && (
        <>
          <Divider />
          <Typography variant="h6" component="h2">
            Archived
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Archived cars keep their history in Records and exports, but can’t receive new purchases.
          </Typography>
          {archived.map(renderCar)}
        </>
      )}

      {editing && <CarDialog car={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name ?? 'car'}?`}
        confirmLabel={deletingCount ? `Delete car and ${deletingCount} purchase${deletingCount === 1 ? '' : 's'}` : 'Delete car'}
        destructive
        onCancel={() => setDeleting(null)}
        extra={
          deletingCount > 0 && deleting && !deleting.archived ? (
            <Button
              onClick={async () => {
                const c = deleting;
                setDeleting(null);
                if (await setCarArchived(c.id, true)) notify(`${c.name} archived.`, 'success');
              }}
            >
              Archive instead
            </Button>
          ) : undefined
        }
        onConfirm={async () => {
          const c = deleting!;
          setDeleting(null);
          if (await deleteCar(c.id)) notify(`${c.name} deleted.`, 'success');
        }}
      >
        {deletingCount > 0 ? (
          <Stack spacing={1}>
            <Alert severity="warning">
              This car has {deletingCount} purchase{deletingCount === 1 ? '' : 's'}. Deleting the car permanently deletes
              them too. This cannot be undone.
            </Alert>
            <Typography variant="body2">
              Archiving keeps the history and just hides the car when adding new purchases. Consider exporting a backup first.
            </Typography>
          </Stack>
        ) : (
          <Typography>This car has no purchases. This cannot be undone.</Typography>
        )}
      </ConfirmDialog>
    </Stack>
  );
}
