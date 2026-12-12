const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const numberFmt = new Intl.NumberFormat('en-GB');
const relativeFmt = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });

const toDate = (v: string | Date) => (typeof v === 'string' ? new Date(v) : v);

export const formatDate = (v?: string | Date | null) => (v ? dateFmt.format(toDate(v)) : '—');
export const formatDateTime = (v?: string | Date | null) => (v ? dateTimeFmt.format(toDate(v)) : '—');
export const formatNumber = (n: number) => numberFmt.format(n);

/** "3 hours ago", "yesterday", "in 2 days". */
export function formatRelative(v?: string | Date | null): string {
  if (!v) return '—';
  const diffSec = (toDate(v).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, secs] of units) {
    if (Math.abs(diffSec) >= secs) return relativeFmt.format(Math.round(diffSec / secs), unit);
  }
  return 'just now';
}

export const pluralize = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
