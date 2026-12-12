import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** An organisation's website as a link that can only open an http(s) page. */
export const safeUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
