import { getAccessToken } from './authClient';
import type {
  Activity,
  ActivityDraft,
  Contact,
  ContactDraft,
  FieldErrors,
  Firm,
  FirmDetailData,
  FirmDraft,
  FirmQuery,
  ImportRow,
  Intel,
  IntelDraft,
  ListQuery,
} from './types';

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001').replace(/\/+$/, '');

/** An error carrying per-field messages from the backend, for inline display. */
export class ApiError extends Error {
  status: number;
  fieldErrors: FieldErrors;
  /** Problems found in an import file, one per line. */
  problems: string[];

  constructor(
    message: string,
    status: number,
    fieldErrors: FieldErrors = {},
    problems: string[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.problems = problems;
  }
}

/** Lets forms without inline field errors still show what was wrong. */
function firstMessage(errors?: Record<string, string>): string | undefined {
  return errors && Object.values(errors)[0];
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError('You are signed out. Please sign in again.', 401);
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        // The backend forwards this same token to the Neon Data API.
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0);
  }

  if (response.status === 204) return undefined as T;

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      body?.error ?? firstMessage(body?.errors) ?? 'Something went wrong. Please try again.',
      response.status,
      body?.errors ?? {},
      body?.problems ?? [],
    );
  }

  return body as T;
}

/** Empty optional fields are sent as '' so the backend clears them to NULL. */
function toPayload(draft: ContactDraft) {
  return {
    name: draft.name,
    company: draft.company,
    role: draft.role,
    where_met: draft.where_met,
    notes: draft.notes,
    priority: draft.priority,
    firm_id: draft.firm_id,
    email: draft.email,
    linkedin_url: draft.linkedin_url,
  };
}

export const contactsApi = {
  async list(query: ListQuery): Promise<Contact[]> {
    const params = new URLSearchParams({ sort: query.sort, order: query.order });
    if (query.priority !== 'all') params.set('priority', query.priority);
    if (query.q.trim()) params.set('q', query.q.trim());

    const body = await request<{ contacts: Contact[] }>(`/api/contacts?${params}`);
    return body.contacts;
  },

  async create(draft: ContactDraft): Promise<Contact> {
    const body = await request<{ contact: Contact }>('/api/contacts', {
      method: 'POST',
      body: JSON.stringify(toPayload(draft)),
    });
    return body.contact;
  },

  async update(id: number, draft: ContactDraft): Promise<Contact> {
    const body = await request<{ contact: Contact }>(`/api/contacts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(toPayload(draft)),
    });
    return body.contact;
  },

  async remove(id: number): Promise<void> {
    await request<void>(`/api/contacts/${id}`, { method: 'DELETE' });
  },
};

const send = <T>(method: 'POST' | 'PATCH', path: string, body: unknown) =>
  request<T>(path, { method, body: JSON.stringify(body) });

/** There is no remove(): firms are closed with a status, never deleted. */
export const firmsApi = {
  async list(query: FirmQuery): Promise<Firm[]> {
    const params = new URLSearchParams({ ...query });
    return (await request<{ firms: Firm[] }>(`/api/firms?${params}`)).firms;
  },
  get: (id: number) => request<FirmDetailData>(`/api/firms/${id}`),
  async create(draft: FirmDraft): Promise<Firm> {
    return (await send<{ firm: Firm }>('POST', '/api/firms', draft)).firm;
  },
  async update(id: number, changes: Partial<FirmDraft>): Promise<Firm> {
    return (await send<{ firm: Firm }>('PATCH', `/api/firms/${id}`, changes)).firm;
  },
  async addIntel(id: number, draft: IntelDraft): Promise<Intel> {
    return (await send<{ intel: Intel }>('POST', `/api/firms/${id}/intel`, draft)).intel;
  },
  async logActivity(id: number, draft: ActivityDraft): Promise<Activity> {
    return (await send<{ activity: Activity }>('POST', `/api/firms/${id}/activities`, draft))
      .activity;
  },
  async import(firms: unknown, preview: boolean): Promise<ImportRow[]> {
    return (await send<{ firms: ImportRow[] }>('POST', '/api/firms/import', { firms, preview }))
      .firms;
  },
};
