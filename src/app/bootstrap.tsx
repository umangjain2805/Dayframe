import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '../index.css';
import { initStore, onStoreError } from '../storage/store';
import { toast } from '../storage/ui';
import { Providers } from './Providers';

/** Loads saved data (running migrations when needed), then renders a Dayframe page. */
export function bootstrap(render: () => ReactNode) {
  const root = createRoot(document.getElementById('root')!);
  onStoreError((msg) => toast(msg, 'error'));
  initStore()
    .catch((err: unknown) => {
      console.error('Dayframe: failed to load saved data, using defaults.', err);
    })
    .finally(() => {
      root.render(
        <StrictMode>
          <Providers>{render()}</Providers>
        </StrictMode>,
      );
    });
}
