import { useState } from 'react';
import {
  Alert, AppBar, BottomNavigation, BottomNavigationAction, Box, CircularProgress, Container, Fab, Paper, Snackbar,
  Tab, Tabs, Toolbar, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import BackupIcon from '@mui/icons-material/Backup';
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar';
import ListAltIcon from '@mui/icons-material/ListAlt';
import SettingsIcon from '@mui/icons-material/Settings';
import { BackupView } from './components/BackupView';
import { CarDialog } from './components/CarDialog';
import { CarsView } from './components/CarsView';
import { PurchaseDialog } from './components/PurchaseDialog';
import { RecordsView } from './components/RecordsView';
import { SettingsView } from './components/SettingsView';
import { useData } from './state/DataContext';

type View = 'records' | 'cars' | 'settings' | 'backup';

export default function App() {
  const { ready, fatalError, cars, toast, dismissToast } = useData();
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));
  const [view, setView] = useState<View>('records');
  const [addingPurchase, setAddingPurchase] = useState(false);
  const [addingCar, setAddingCar] = useState(false);

  if (fatalError) {
    return (
      <Container sx={{ py: 4 }}>
        <Alert severity="error">
          Gas Tracker can’t store data in this browser: {fatalError} Private browsing or disabled site data can cause this.
        </Alert>
      </Container>
    );
  }
  if (!ready) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', height: '100dvh' }}>
        <CircularProgress aria-label="Loading" />
      </Box>
    );
  }

  const hasActiveCar = cars.some((c) => !c.archived);
  // FR-4: no car yet -> create one first, then continue to the purchase form.
  const startAdd = () => (hasActiveCar ? setAddingPurchase(true) : setAddingCar(true));

  const nav = [
    { value: 'records' as const, label: 'Records', icon: <ListAltIcon /> },
    { value: 'cars' as const, label: 'Cars', icon: <DirectionsCarIcon /> },
    { value: 'settings' as const, label: 'Settings', icon: <SettingsIcon /> },
    { value: 'backup' as const, label: 'Backup', icon: <BackupIcon /> },
  ];

  return (
    <Box sx={{ minHeight: '100dvh', pb: mobile ? 'calc(120px + env(safe-area-inset-bottom))' : 4 }}>
      <AppBar position="sticky" color="primary" enableColorOnDark>
        <Toolbar sx={{ gap: 2 }}>
          <Typography variant="h6" component="div" sx={{ flexGrow: mobile ? 1 : 0 }}>
            ⛽ Gas Tracker
          </Typography>
          {!mobile && (
            <Tabs value={view} onChange={(_, v: View) => setView(v)} textColor="inherit" indicatorColor="secondary" sx={{ flexGrow: 1 }}>
              {nav.map((n) => (
                <Tab key={n.value} value={n.value} label={n.label} icon={n.icon} iconPosition="start" />
              ))}
            </Tabs>
          )}
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ pt: 3 }} component="main">
        {view === 'records' && <RecordsView onAdd={startAdd} />}
        {view === 'cars' && <CarsView />}
        {view === 'settings' && <SettingsView />}
        {view === 'backup' && <BackupView />}
      </Container>

      {(view === 'records' || view === 'cars') && (
        <Fab
          color="primary"
          variant="extended"
          aria-label="Add purchase"
          onClick={startAdd}
          sx={{ position: 'fixed', right: 16, bottom: mobile ? 'calc(72px + env(safe-area-inset-bottom))' : 24 }}
        >
          <AddIcon sx={{ mr: 1 }} /> Add purchase
        </Fab>
      )}

      {mobile && (
        <Paper elevation={8} sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, pb: 'env(safe-area-inset-bottom)' }}>
          <BottomNavigation showLabels value={view} onChange={(_, v: View) => setView(v)}>
            {nav.map((n) => (
              <BottomNavigationAction key={n.value} value={n.value} label={n.label} icon={n.icon} />
            ))}
          </BottomNavigation>
        </Paper>
      )}

      {addingPurchase && <PurchaseDialog onClose={() => setAddingPurchase(false)} />}
      {addingCar && (
        <CarDialog
          intro="Add a car first. Then you can record fuel purchases for it."
          onClose={() => setAddingCar(false)}
          onSaved={() => setAddingPurchase(true)}
        />
      )}

      <Snackbar
        open={!!toast}
        autoHideDuration={toast?.severity === 'error' ? 10000 : 4000}
        onClose={(_, reason) => reason !== 'clickaway' && dismissToast()}
        anchorOrigin={{ vertical: mobile ? 'top' : 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert severity={toast.severity} variant="filled" onClose={dismissToast} sx={{ width: '100%' }}>
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
