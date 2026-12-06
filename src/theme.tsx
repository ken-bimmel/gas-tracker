import { useMemo, type ReactNode } from 'react';
import { CssBaseline, ThemeProvider, createTheme, useMediaQuery } from '@mui/material';

export function AppTheme({ children }: { children: ReactNode }) {
  const dark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = useMemo(
    () =>
      createTheme({
        palette: { mode: dark ? 'dark' : 'light', primary: { main: dark ? '#90caf9' : '#1565c0' } },
        shape: { borderRadius: 10 },
        components: {
          // Comfortable touch targets on phones.
          MuiButton: { styleOverrides: { root: { minHeight: 44, textTransform: 'none' } } },
          MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
          MuiTextField: { defaultProps: { fullWidth: true } },
        },
      }),
    [dark],
  );
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
