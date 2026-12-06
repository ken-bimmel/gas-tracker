import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import App from './App';
import { DataProvider } from './state/DataContext';
import { AppTheme } from './theme';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppTheme>
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <DataProvider>
          <App />
        </DataProvider>
      </LocalizationProvider>
    </AppTheme>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
