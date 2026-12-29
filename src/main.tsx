import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import { App } from './App';
import { initStore, onStoreError } from './storage/store';
import { toast } from './storage/ui';

const root = createRoot(document.getElementById('root')!);

onStoreError((msg) => toast(msg, 'error'));

initStore()
  .catch((err: unknown) => {
    console.error('Dayframe: failed to load saved data, using defaults.', err);
  })
  .finally(() => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
