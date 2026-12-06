import { Typography, type TypographyProps } from '@mui/material';
import { FULL_TANK_NOTE } from '../domain/constants';

export function FullTankNote(props: TypographyProps) {
  return (
    <Typography variant="caption" color="text.secondary" component="p" {...props}>
      {FULL_TANK_NOTE}
    </Typography>
  );
}
