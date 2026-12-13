import { ApiError } from '@/services/api';
import { reportService, type SubmitReportInput } from '@/services/reportService';
import type { SubmitReportResponse } from '@/types/api';

const DB_NAME = 'mirembe-offline';
const STORE = 'reports';

export interface WaitingReport {
  id: string;
  body: SubmitReportInput;
  savedAt: string;
  status: 'waiting';
}

export interface SentReceipt {
  id: string;
  savedAt: string;
  status: 'sent';
  result: SubmitReportResponse;
}

export interface FailedReport {
  id: string;
  body: SubmitReportInput;
  savedAt: string;
  status: 'failed';
  message: string;
}

type Row = WaitingReport | SentReceipt | FailedReport;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = fn(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export function saveWaitingReport(body: SubmitReportInput): Promise<WaitingReport> {
  const row: WaitingReport = { id: crypto.randomUUID(), body, savedAt: new Date().toISOString(), status: 'waiting' };
  return run('readwrite', (store) => store.put(row)).then(() => row);
}

export async function listRows(): Promise<Row[]> {
  const rows = await run<Row[]>('readonly', (store) => store.getAll());
  return rows.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
}

export function dismissReceipt(id: string): Promise<void> {
  return run('readwrite', (store) => store.delete(id)).then(() => undefined);
}

let flushing = false;

/** Sends saved reports. A reference number exists only after the server accepts one. */
export async function flushWaitingReports(): Promise<{ sent: SubmitReportResponse[]; waiting: number }> {
  if (flushing || !navigator.onLine) {
    const waiting = (await listRows()).filter((row) => row.status === 'waiting').length;
    return { sent: [], waiting };
  }
  flushing = true;
  const sent: SubmitReportResponse[] = [];
  try {
    const rows = await listRows();
    for (const row of rows) {
      if (row.status !== 'waiting') continue;
      try {
        const result = await reportService.submit(row.body);
        const receipt: SentReceipt = { id: row.id, savedAt: row.savedAt, status: 'sent', result };
        await run('readwrite', (store) => store.put(receipt));
        sent.push(result);
      } catch (err) {
        if (err instanceof ApiError && err.isNetwork) break;
        const failed: FailedReport = {
          id: row.id,
          body: row.body,
          savedAt: row.savedAt,
          status: 'failed',
          message: err instanceof ApiError ? err.message : 'The report was not accepted.',
        };
        await run('readwrite', (store) => store.put(failed));
      }
    }
  } finally {
    flushing = false;
  }
  const waiting = (await listRows()).filter((row) => row.status === 'waiting').length;
  return { sent, waiting };
}
