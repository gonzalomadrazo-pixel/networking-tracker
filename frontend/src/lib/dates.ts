/**
 * Calendar-date helpers. Dates are YYYY-MM-DD strings, which compare correctly
 * as text. "Today" is the user's local day: toISOString() would jump to tomorrow
 * every evening in California.
 */
import type { Firm } from './types';

function toText(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function toLocal(text: string): Date {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export const today = () => toText(new Date());

export function addDays(text: string, days: number): string {
  const date = toLocal(text);
  date.setDate(date.getDate() + days);
  return toText(date);
}

export function formatDate(text: string): string {
  return toLocal(text).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export type Bucket = 'Overdue' | 'Next 7 days' | 'Later' | 'No date' | 'Closed';
export const BUCKETS: Bucket[] = ['Overdue', 'Next 7 days', 'Later', 'No date', 'Closed'];

/** Today counts as "Next 7 days", not overdue. */
export function bucketFor(firm: Pick<Firm, 'next_action_on' | 'status'>, now = today()): Bucket {
  if (firm.status === 'closed') return 'Closed';
  const due = firm.next_action_on;
  if (!due) return 'No date';
  if (due < now) return 'Overdue';
  return due <= addDays(now, 7) ? 'Next 7 days' : 'Later';
}
