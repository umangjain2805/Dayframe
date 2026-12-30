import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '../index.css';
import { initStore, onStoreError } from '../storage/store';
import { toast } from '../storage/ui';
import { Providers } from './Providers';
import { storage } from '../storage/adapter';
import { cleanupExpiredVideos, idbVideoStore } from '../lib/speakingVideo';

/** Loads saved data (running migrations when needed), then renders a Dayframe page. */
export function bootstrap(render: () => ReactNode) {
  // After the extension is rebuilt/updated, an already-open page may still reference old
  // chunk filenames that no longer exist. Reload once to pick up the new files.
  window.addEventListener('vite:preloadError', (e) => {
    e.preventDefault();
    if (sessionStorage.getItem('dayframe-chunk-reload') !== '1') {
      sessionStorage.setItem('dayframe-chunk-reload', '1');
      location.reload();
    }
  });
  window.addEventListener('unhandledrejection', (e) => {
    const msg = String((e.reason as Error | undefined)?.message ?? e.reason);
    if (/dynamically imported module/i.test(msg) && sessionStorage.getItem('dayframe-chunk-reload') !== '1') {
      e.preventDefault();
      sessionStorage.setItem('dayframe-chunk-reload', '1');
      location.reload();
    }
  });
  setTimeout(() => sessionStorage.removeItem('dayframe-chunk-reload'), 5000);

  const root = createRoot(document.getElementById('root')!);
  onStoreError((msg) => toast(msg, 'error'));
  initStore()
    .catch((err: unknown) => {
      console.error('Dayframe: failed to load saved data, using defaults.', err);
    })
    .finally(() => {
      // Delete recordings older than 5 days whenever Dayframe opens (also runs hourly in the service worker).
      void cleanupExpiredVideos(idbVideoStore, storage).catch(() => undefined);
      root.render(
        <StrictMode>
          <Providers>{render()}</Providers>
        </StrictMode>,
      );
    });
}
