import { useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List,
  ListItem, ListItemText, Stack, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import { newId, type GasType } from '../domain/types';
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
