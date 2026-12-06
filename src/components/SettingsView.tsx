import { useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List,
  ListItem, ListItemText, Stack, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import { findStation, MAX_STATION_NAME, moveStation, moveToTop, normalizeOrder, setDefaultStation } from '../domain/stations';
import { newId, type GasType, type Station } from '../domain/types';
import { useData } from '../state/DataContext';
import { ConfirmDialog } from './ConfirmDialog';

const MAX_LEN = 40;

function GasTypeDialog({ gas, onClose }: { gas?: GasType; onClose: () => void }) {
  const { gasTypes, saveGasType, notify } = useData();
  const theme = useTheme();
  const small = useMediaQuery(theme.breakpoints.down('sm'));
  const [name, setName] = useState(gas?.name ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const error = !trimmed
    ? 'Name is required.'
    : trimmed.length > MAX_LEN
      ? `Keep it under ${MAX_LEN} characters.`
      : gasTypes.some((g) => g.id !== gas?.id && g.name.toLowerCase() === trimmed.toLowerCase())
        ? 'That gas type already exists.'
        : '';

  async function submit() {
    setSubmitted(true);
    if (error) return;
    setBusy(true);
    const ok = await saveGasType({ id: gas?.id ?? newId(), name: trimmed });
    setBusy(false);
    if (ok) {
      notify(gas ? 'Gas type renamed.' : 'Gas type added.', 'success');
      onClose();
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={small}>
      <DialogTitle>{gas ? 'Rename gas type' : 'Add gas type'}</DialogTitle>
      <DialogContent dividers>
        <TextField
          autoFocus
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={submitted && !!error}
          helperText={submitted && error ? error : 'For example “Premium (93)” or “Ethanol-free”.'}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
          sx={{ mt: 0.5 }}
        />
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

function StationDialog({ onClose }: { onClose: () => void }) {
  const { stations, saveStations, notify } = useData();
  const theme = useTheme();
  const small = useMediaQuery(theme.breakpoints.down('sm'));
  const [name, setName] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const error = !trimmed
    ? 'Name is required.'
    : trimmed.length > MAX_STATION_NAME
      ? `Keep it under ${MAX_STATION_NAME} characters.`
      : findStation(stations, trimmed)
        ? 'That station is already in your list.'
        : '';

  async function submit() {
    setSubmitted(true);
    if (error) return;
    setBusy(true);
    // New stations go to the bottom of the list.
    const ok = await saveStations([...stations, { id: newId(), name: trimmed, order: stations.length }]);
    setBusy(false);
    if (ok) {
      notify('Gas station added to the bottom of the list.', 'success');
      onClose();
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={small}>
      <DialogTitle>Add gas station</DialogTitle>
      <DialogContent dividers>
        <TextField
          autoFocus
          label="Station name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={submitted && !!error}
          helperText={submitted && error ? error : 'It will be added to the bottom of the list. Reorder it afterwards.'}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
          sx={{ mt: 0.5 }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={busy}>
          Add
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function StationsCard() {
  const { stations, purchases, saveStations, notify } = useData();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Station | null>(null);
  const sorted = normalizeOrder(stations);
  const used = (name: string) => purchases.filter((p) => p.stationBrand === name).length;

  return (
    <Card variant="outlined">
      <CardContent>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Box>
            <Typography variant="h6" component="h2">
              Gas stations
            </Typography>
            <Typography variant="body2" color="text.secondary">
              The order here is the order of the station dropdown, so put the ones you use most at the top. Star one to
              pre-select it on new purchases. “Other…” always stays at the bottom of the dropdown; stations you add through it
              are appended to this list.
            </Typography>
          </Box>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAdding(true)} sx={{ flexShrink: 0 }}>
            Add
          </Button>
        </Stack>
        <List sx={{ mt: 1 }}>
          {sorted.length === 0 && <Alert severity="info">No stations. Add one, or pick “Other…” when recording a purchase.</Alert>}
          {sorted.map((s, i) => (
            <ListItem key={s.id} divider disableGutters sx={{ flexWrap: 'wrap', gap: 0.5 }}>
              <Tooltip title={s.isDefault ? 'Default station (click to clear)' : 'Make default'}>
                <IconButton
                  aria-label={s.isDefault ? `Clear default station ${s.name}` : `Make ${s.name} the default station`}
                  aria-pressed={!!s.isDefault}
                  color={s.isDefault ? 'primary' : 'default'}
                  onClick={() => void saveStations(setDefaultStation(sorted, s.isDefault ? null : s.id))}
                >
                  {s.isDefault ? <StarIcon /> : <StarBorderIcon />}
                </IconButton>
              </Tooltip>
              <ListItemText
                sx={{ flex: '1 1 120px', minWidth: 0 }}
                primary={s.name}
                secondary={`${used(s.name)} purchase${used(s.name) === 1 ? '' : 's'}${s.isDefault ? ' · default' : ''}`}
              />
              <Box sx={{ whiteSpace: 'nowrap' }}>
                <Tooltip title="Move to top">
                  <span>
                    <IconButton aria-label={`Move ${s.name} to top`} disabled={i === 0} onClick={() => void saveStations(moveToTop(sorted, s.id))}>
                      <VerticalAlignTopIcon />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Move up">
                  <span>
                    <IconButton aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => void saveStations(moveStation(sorted, s.id, -1))}>
                      <ArrowUpwardIcon />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Move down">
                  <span>
                    <IconButton
                      aria-label={`Move ${s.name} down`}
                      disabled={i === sorted.length - 1}
                      onClick={() => void saveStations(moveStation(sorted, s.id, 1))}
                    >
                      <ArrowDownwardIcon />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Delete">
                  <IconButton aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s)}>
                    <DeleteIcon />
                  </IconButton>
                </Tooltip>
              </Box>
            </ListItem>
          ))}
          {sorted.length > 0 && (
            <ListItem disableGutters>
              <ListItemText sx={{ pl: 1.5 }} primary="Other…" secondary="Always last in the dropdown. Not editable." slotProps={{ primary: { color: 'text.secondary' } }} />
            </ListItem>
          )}
        </List>
      </CardContent>

      {adding && <StationDialog onClose={() => setAdding(false)} />}

      <ConfirmDialog
        open={!!deleting}
        title={`Remove ${deleting?.name ?? 'station'}?`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const s = deleting!;
          setDeleting(null);
          if (await saveStations(sorted.filter((x) => x.id !== s.id))) notify(`${s.name} removed from your list.`, 'success');
        }}
      >
        {deleting && (
          <Typography>
            This removes “{deleting.name}” from the dropdown{deleting.isDefault ? ' and clears your default station' : ''}.
            {used(deleting.name) > 0
              ? ` The ${used(deleting.name)} existing purchase(s) keep their station name and are not changed.`
              : ''}{' '}
            You can add it back at any time.
          </Typography>
        )}
      </ConfirmDialog>
    </Card>
  );
}

export function SettingsView() {
  const { gasTypes, cars, purchases, deleteGasType, notify } = useData();
  const [editing, setEditing] = useState<GasType | 'new' | null>(null);
  const [deleting, setDeleting] = useState<GasType | null>(null);

  const sorted = [...gasTypes].sort((a, b) => a.name.localeCompare(b.name));
  const purchaseCount = (id: string) => purchases.filter((p) => p.gasTypeId === id).length;
  const carCount = (id: string) => cars.filter((c) => c.defaultGasTypeId === id).length;
  const inUse = deleting ? purchaseCount(deleting.id) + carCount(deleting.id) > 0 : false;

  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">
        Settings
      </Typography>
      <StationsCard />
      <Card variant="outlined">
        <CardContent>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Box>
              <Typography variant="h6" component="h2">
                Gas types
              </Typography>
              <Typography variant="body2" color="text.secondary">
                The kinds of fuel you can choose when recording a purchase. Set each car’s default on the Cars screen.
              </Typography>
            </Box>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing('new')} sx={{ flexShrink: 0 }}>
              Add
            </Button>
          </Stack>
          <List sx={{ mt: 1 }}>
            {sorted.length === 0 && (
              <Alert severity="info">No gas types. Add one to start tagging purchases with the kind of gas used.</Alert>
            )}
            {sorted.map((g) => {
              const used = purchaseCount(g.id);
              const defaults = carCount(g.id);
              return (
                <ListItem
                  key={g.id}
                  divider
                  disableGutters
                  secondaryAction={
                    <>
                      <Tooltip title="Rename">
                        <IconButton aria-label={`Rename ${g.name}`} onClick={() => setEditing(g)}>
                          <EditIcon />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton aria-label={`Delete ${g.name}`} onClick={() => setDeleting(g)}>
                          <DeleteIcon />
                        </IconButton>
                      </Tooltip>
                    </>
                  }
                  sx={{ pr: 12 }}
                >
                  <ListItemText
                    primary={g.name}
                    secondary={`${used} purchase${used === 1 ? '' : 's'}${defaults ? ` · default for ${defaults} car${defaults === 1 ? '' : 's'}` : ''}`}
                  />
                </ListItem>
              );
            })}
          </List>
        </CardContent>
      </Card>

      {editing && <GasTypeDialog gas={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}

      <ConfirmDialog
        open={!!deleting}
        title={inUse ? `Can’t delete ${deleting?.name}` : `Delete ${deleting?.name ?? 'gas type'}?`}
        confirmLabel={inUse ? 'OK' : 'Delete'}
        cancelLabel={inUse ? 'Close' : 'Cancel'}
        destructive={!inUse}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const g = deleting!;
          setDeleting(null);
          if (inUse) return;
          if (await deleteGasType(g.id)) notify(`${g.name} deleted.`, 'success');
        }}
      >
        {deleting && inUse ? (
          <Alert severity="info">
            “{deleting.name}” is used by {purchaseCount(deleting.id)} purchase(s) and is the default for {carCount(deleting.id)} car(s).
            Rename it instead, or change those records first.
          </Alert>
        ) : (
          <Typography>This gas type isn’t used by any purchase or car. This cannot be undone.</Typography>
        )}
      </ConfirmDialog>
    </Stack>
  );
}
