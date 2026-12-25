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
  firm_id: number | null;
  email: string | null;
  linkedin_url: string | null;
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
  firm_id: number | null;
  email: string;
  linkedin_url: string;
}

export const EMPTY_DRAFT: ContactDraft = {
  name: '',
  company: '',
  role: '',
  where_met: '',
  notes: '',
  priority: 'medium',
  firm_id: null,
  email: '',
  linkedin_url: '',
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

// ---------------------------------------------------------------------------
// Firm pipeline. Vocabularies mirror backend/src/validateFirms.js.
// ---------------------------------------------------------------------------

export const STATUS_LABELS = {
  to_research: 'To research',
  to_contact: 'To contact',
  contacted: 'Contacted',
  in_conversation: 'In conversation',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  closed: 'Closed',
} as const;
export type FirmStatus = keyof typeof STATUS_LABELS;

export const ELIGIBILITY_LABELS = {
  mba_open: 'MBA open',
  unverified: 'Unverified',
  direct_outreach: 'Direct outreach',
  not_eligible: 'Not eligible',
} as const;
export type Eligibility = keyof typeof ELIGIBILITY_LABELS;

export const ACTIVITY_LABELS = {
  email: 'Email',
  linkedin: 'LinkedIn',
  call: 'Call',
  meeting: 'Meeting',
  application: 'Application',
  note: 'Note',
} as const;
export type ActivityKind = keyof typeof ACTIVITY_LABELS;

export const PRIORITY_LABELS: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' };

/** Turn a label map into Mantine Select options. */
export const toOptions = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Dates are plain YYYY-MM-DD strings, with no time or timezone. */
export interface Firm {
  id: number;
  /** Stable ID for other systems. Never changes after the firm is created. */
  slug: string;
  name: string;
  firm_type: string | null;
  location: string | null;
  priority: Priority;
  status: FirmStatus;
  eligibility: Eligibility;
  program: string | null;
  program_details: string | null;
  deadline_on: string | null;
  timing_note: string | null;
  us_role: boolean;
  work_auth_note: string | null;
  next_action: string | null;
  next_action_on: string | null;
  created_at: string;
  updated_at: string;
}

/** Editable firm fields. Empty strings clear a field. */
export interface FirmDraft {
  name: string;
  firm_type: string;
  location: string;
  priority: Priority;
  status: FirmStatus;
  eligibility: Eligibility;
  program: string;
  program_details: string;
  deadline_on: string;
  timing_note: string;
  us_role: boolean;
  work_auth_note: string;
  next_action: string;
  next_action_on: string;
}

export interface Intel {
  id: number;
  firm_id: number;
  fact: string;
  source_url: string | null;
  source_date: string | null;
  checked_on: string | null;
  verified: boolean;
  created_at: string;
}

export interface IntelDraft {
  fact: string;
  source_url: string;
  source_date: string;
  checked_on: string;
  verified: boolean;
}

export interface Activity {
  id: number;
  firm_id: number;
  contact_id: number | null;
  kind: ActivityKind;
  occurred_on: string;
  summary: string;
  created_at: string;
}

export interface ActivityDraft {
  kind: ActivityKind;
  occurred_on: string;
  contact_id: number | null;
  summary: string;
}

export interface FirmDetailData {
  firm: Firm;
  intel: Intel[];
  activities: Activity[];
  contacts: Contact[];
}

export interface FirmQuery {
  status: FirmStatus | 'open' | 'all';
  priority: Priority | 'all';
  eligibility: Eligibility | 'all';
}

export interface ImportRow {
  slug: string;
  name: string;
  priority: Priority;
  us_role: boolean;
  next_action: string | null;
  next_action_on: string | null;
  intel_count: number;
  unverified_count: number;
  result: 'add' | 'skip';
}
