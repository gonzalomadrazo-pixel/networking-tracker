import type { Contact } from './types';

const LINKEDIN_IN_TEXT = /https:\/\/www\.linkedin\.com\/[^\s<>"')\]]+/i;

/** Prefer the dedicated field, then scan notes and other text for a LinkedIn URL. */
export function linkedInUrl(contact: Pick<Contact, 'linkedin_url' | 'notes' | 'where_met' | 'company' | 'role' | 'email'>): string | null {
  if (contact.linkedin_url && /linkedin\.com/i.test(contact.linkedin_url)) {
    return contact.linkedin_url;
  }
  const haystack = [contact.notes, contact.where_met, contact.company, contact.role, contact.email]
    .filter((value): value is string => Boolean(value))
    .join(' ');
  const match = haystack.match(LINKEDIN_IN_TEXT);
  if (!match) return null;
  return match[0].replace(/[.,;]+$/, '');
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}
