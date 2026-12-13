import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './i18n';
import './index.css';
import { syncGoogleTranslateCookie } from './i18n/googleTranslate';
import { registerOffline } from './offline/register';
import { armStaleAppRecovery, reloadStaleApp } from './lib/reloadStaleApp';
import App from './App';

syncGoogleTranslateCookie();
registerOffline();
armStaleAppRecovery();
window.addEventListener('vite:preloadError', (event) => {
  const failure = event instanceof Event && 'payload' in event ? event.payload : event;
  if (reloadStaleApp(failure)) event.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
