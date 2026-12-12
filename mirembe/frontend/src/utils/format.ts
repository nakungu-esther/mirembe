import i18n from '@/i18n';
import { intlLocale } from '@/i18n/languages';
import { translateText } from '@/i18n/translate';

function locale() {
  return intlLocale(i18n.language);
}

const toDate = (v: string | Date) => (typeof v === 'string' ? new Date(v) : v);

export const formatDate = (v?: string | Date | null) => (v ? new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(toDate(v)) : '—');
export const formatDateTime = (v?: string | Date | null) => (v ? new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(toDate(v)) : '—');
export const formatNumber = (n: number) => new Intl.NumberFormat(locale()).format(n);
/** Uganda shillings. The currency does not change with the language. */
export const formatMoney = (n: number) => new Intl.NumberFormat(locale(), { style: 'currency', currency: 'UGX', maximumFractionDigits: 0 }).format(n);

/** "3 hours ago", "yesterday", "in 2 days". */
export function formatRelative(v?: string | Date | null): string {
  if (!v) return '—';
  const diffSec = (toDate(v).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const relative = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  for (const [unit, secs] of units) {
    if (Math.abs(diffSec) >= secs) return relative.format(Math.round(diffSec / secs), unit);
  }
  return translateText('just now');
}

export const pluralize = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${translateText(n === 1 ? one : many)}`;

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
