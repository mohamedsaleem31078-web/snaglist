import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ToastProvider } from './components/ui/Toast';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD && window.location.port !== '4173') {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, reg) {
        if (!reg) return;
        const checkUpdate = () => {
          if (typeof navigator === 'undefined' || navigator.onLine) {
            void reg.update().catch(() => {});
          }
        };
        checkUpdate();
        window.addEventListener('online', checkUpdate);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkUpdate();
          }
        });
      },
    });
  } else if (import.meta.env.DEV) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((reg) => {
        void reg.unregister();
      });
    }).catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <ToastProvider defaultPosition="top-center">
    <App />
  </ToastProvider>
);
