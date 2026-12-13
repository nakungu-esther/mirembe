import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './i18n';
import './index.css';
import { syncGoogleTranslateCookie } from './i18n/googleTranslate';
import { registerOffline } from './offline/register';
import App from './App';

syncGoogleTranslateCookie();
registerOffline();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
