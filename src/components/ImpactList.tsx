import { List, ListItem, ListItemText, Typography } from '@mui/material';
import type { ImpactRow } from '../domain/analysis';
import { dateTime, mpg, odo } from '../domain/format';

const MAX = 8;

function change(label: string, a: string, b: string): string | null {
  return a === b ? null : `${label} ${a} → ${b}`;
}

export function describeImpact(r: ImpactRow): string {
  return [
    change('previous odometer', odo(r.before.previousOdometer), odo(r.after.previousOdometer)),
    change('miles', odo(r.before.miles), odo(r.after.miles)),
    change('MPG', mpg(r.before.mpg), mpg(r.after.mpg)),
  ]
    .filter(Boolean)
    .join('; ');
}

export function ImpactList({ impacts }: { impacts: ImpactRow[] }) {
  if (!impacts.length) return null;
  return (
    <>
      <Typography variant="body2" sx={{ mb: 0.5 }}>
        {impacts.length === 1 ? '1 other record would change:' : `${impacts.length} other records would change:`}
      </Typography>
      <List dense disablePadding>
        {impacts.slice(0, MAX).map((r) => (
          <ListItem key={r.id} disableGutters>
            <ListItemText primary={`${dateTime(r.purchasedAt)} (${r.carName})`} secondary={describeImpact(r)} />
          </ListItem>
        ))}
      </List>
      {impacts.length > MAX && <Typography variant="caption">…and {impacts.length - MAX} more.</Typography>}
    </>
  );
}
