const RELOAD_KEY = 'mirembe-chunk-reload';

/** True when the open app is asking for a script from a publish that has been replaced. */
export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically imported module/i.test(message);
}

/** Drops the saved copy of the app and opens the current publish. */
export async function recoverStaleApp(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // A blocked storage API still continues to the fresh navigation below.
  }
  const next = new URL(window.location.href);
  next.searchParams.set('fresh', String(Date.now()));
  window.location.replace(next.toString());
}

/**
 * Loads the current publish. Two automatic attempts are enough; a later click can try again.
 * A real outage stays on screen instead of reloading forever.
 */
export function reloadStaleApp(error: unknown): boolean {
  if (!isStaleChunkError(error)) return false;
  try {
    const attempts = Number(sessionStorage.getItem(RELOAD_KEY) || '0');
    if (attempts >= 2) return false;
    sessionStorage.setItem(RELOAD_KEY, String(attempts + 1));
  } catch {
    // Private mode can block session storage. One navigation is still worth doing.
  }
  void recoverStaleApp();
  return true;
}

/** After the new publish has stayed open, allow another recovery on a later publish. */
export function armStaleAppRecovery(): void {
  window.setTimeout(() => {
    try {
      sessionStorage.removeItem(RELOAD_KEY);
    } catch {
      // Private mode can block session storage. The page still works.
    }
  }, 15000);
}
