const RELOAD_KEY = 'mirembe-chunk-reload';

/** True when the open app is asking for a script from a publish that has been replaced. */
export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically imported module/i.test(message);
}

/**
 * Loads the current publish once. A second failure in the same tab stays on screen
 * so a real outage does not reload forever.
 */
export function reloadStaleApp(error: unknown): boolean {
  if (!isStaleChunkError(error)) return false;
  try {
    if (sessionStorage.getItem(RELOAD_KEY)) return false;
    sessionStorage.setItem(RELOAD_KEY, '1');
  } catch {
    return false;
  }
  window.location.reload();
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
