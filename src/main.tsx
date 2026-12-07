import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import { requestPersistentStorage } from './utils/storage';

if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Clear any stale dev service worker caches so live edits always take effect immediately
    void navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        void reg.unregister();
      }
    });
    if ('caches' in window) {
      void caches.keys().then((keys) => {
        for (const key of keys) {
          if (key.includes('workbox') || key.includes('precache')) {
            void caches.delete(key);
          }
        }
      });
    }
  } else {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          setInterval(() => {
            if (navigator.onLine) {
              void registration.update();
            }
          }, 60 * 60 * 1000);
        }
      },
    });
  }
}

void requestPersistentStorage();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
