export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface Contact {
  id: number;
  name: string;
  company: string | null;
  role: string | null;
  where_met: string | null;
  notes: string | null;
  priority: Priority;
  created_at: string;
  updated_at: string;
}

/** Editable fields. `id`, `user_id` and timestamps are server-owned. */
export interface ContactDraft {
  name: string;
  company: string;
  role: string;
  where_met: string;
  notes: string;
  priority: Priority;
}

export const EMPTY_DRAFT: ContactDraft = {
  name: '',
  company: '',
  role: '',
  where_met: '',
  notes: '',
  priority: 'medium',
};

export type SortField =
  | 'name'
  | 'company'
  | 'role'
  | 'where_met'
  | 'priority'
  | 'created_at'
  | 'updated_at';

export interface ListQuery {
  sort: SortField;
  order: 'asc' | 'desc';
  priority: Priority | 'all';
  q: string;
}

/** Field-level messages from the backend, keyed by field name. */
export type FieldErrors = Partial<Record<keyof ContactDraft | '_', string>>;
