import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { dismissReceipt, flushWaitingReports, listRows, type FailedReport, type SentReceipt } from '@/offline/outbox';
import { Button } from '@/components/ui/button';

/** True while the browser reports a connection. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const comeOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', comeOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', comeOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  return online;
}

/** Tells a visitor when the phone has no connection, and when a saved report has actually been sent. */
export function OfflineBar() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [waiting, setWaiting] = useState(0);
  const [receipts, setReceipts] = useState<SentReceipt[]>([]);
  const [failed, setFailed] = useState<FailedReport[]>([]);

  useEffect(() => {
    let stop = false;
    const refresh = async () => {
      const rows = await listRows();
      if (stop) return;
      setWaiting(rows.filter((row) => row.status === 'waiting').length);
      setReceipts(rows.filter((row): row is SentReceipt => row.status === 'sent'));
      setFailed(rows.filter((row): row is FailedReport => row.status === 'failed'));
    };
    const comeOnline = () => {
      setOnline(true);
      void flushWaitingReports().then(() => refresh());
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', comeOnline);
    window.addEventListener('offline', goOffline);
    void refresh();
    if (navigator.onLine) void flushWaitingReports().then(() => refresh());
    return () => {
      stop = true;
      window.removeEventListener('online', comeOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (online && waiting === 0 && receipts.length === 0 && failed.length === 0) return null;

  return (
    <div className="border-b border-amber-200 bg-amber-50 text-amber-950">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {!online && (
          <p className="flex items-start gap-2 text-sm leading-relaxed">
            <WifiOff className="mt-0.5 size-4 shrink-0" />
            <span>No connection. Pages you already opened on this phone still open. A report you write now stays on the phone until there is a connection. It has no reference number until then.</span>
          </p>
        )}
        {online && waiting > 0 && (
          <p className="text-sm leading-relaxed">{waiting === 1 ? '1 report saved on this phone is being sent.' : `${waiting} reports saved on this phone are being sent.`}</p>
        )}
        {failed.map((row) => (
          <div key={row.id} className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>A saved report was not accepted. {row.message}</p>
            <Button type="button" variant="outline" size="sm" className="shrink-0 bg-white" onClick={() => void dismissReceipt(row.id).then(() => setFailed((current) => current.filter((item) => item.id !== row.id)))}>
              Dismiss
            </Button>
          </div>
        ))}
        {receipts.map((receipt) => (
          <div key={receipt.id} className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>
              A saved report was received. Reference <span className="font-semibold tracking-wide">{receipt.result.referenceNumber}</span>. Tracking code <span className="font-semibold tracking-wide">{receipt.result.trackingCode}</span>. Write both down. The code is not shown again.
            </p>
            <Button type="button" variant="outline" size="sm" className="shrink-0 bg-white" onClick={() => void dismissReceipt(receipt.id).then(() => setReceipts((current) => current.filter((item) => item.id !== receipt.id)))}>
              I wrote them down
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
