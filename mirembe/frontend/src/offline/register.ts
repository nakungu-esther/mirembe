/** Keeps pages this phone has opened, so the next visit can work without data. */
export function registerOffline(): void {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The page still works online when the phone refuses a service worker.
    });
  });
}
