import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Modal, Select, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, contactsApi, firmsApi } from '../lib/api';
import type { Contact, ContactDraft, Firm, Priority } from '../lib/types';
import { AppLayout } from './AppLayout';
import { ContactFormModal } from './ContactFormModal';
import { Avatar, EmptyState, ErrorAlert, LinkedInButton, PriorityPill, SkeletonBlock } from './ui';

export function ContactsPage({ userEmail }: { userEmail: string }) {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [firms, setFirms] = useState<Firm[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [priority, setPriority] = useState<Priority | 'all'>('all');
  const [firmId, setFirmId] = useState<string | 'all'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState<Contact | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextContacts, nextFirms] = await Promise.all([
        contactsApi.list({ sort: 'name', order: 'asc', priority: 'all', q: '' }),
        firmsApi.list({ status: 'all', priority: 'all', eligibility: 'all' }),
      ]);
      setContacts(nextContacts);
      setFirms(nextFirms);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your contacts. Please try again.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const firmName = useMemo(() => new Map(firms.map((firm) => [firm.id, firm.name])), [firms]);

  const visible = useMemo(() => {
    if (!contacts) return [];
    const term = q.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (priority !== 'all' && contact.priority !== priority) return false;
      if (firmId !== 'all' && String(contact.firm_id ?? '') !== firmId) return false;
      if (!term) return true;
      return [contact.name, contact.company, contact.role, contact.where_met, contact.notes, contact.email]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(term));
    });
  }, [contacts, q, priority, firmId]);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  async function handleSubmit(draft: ContactDraft) {
    if (editing) {
      await contactsApi.update(editing.id, draft);
      notifications.show({ color: 'green', message: `Updated ${draft.name.trim()}.` });
    } else {
      await contactsApi.create(draft);
      notifications.show({ color: 'green', message: `Added ${draft.name.trim()}.` });
    }
    setFormOpen(false);
    await load();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await contactsApi.remove(deleting.id);
      notifications.show({ color: 'green', message: `Deleted ${deleting.name}.` });
      setDeleting(null);
      await load();
    } catch (err) {
      notifications.show({
        color: 'red',
        message: err instanceof ApiError ? err.message : 'Could not delete that contact.',
      });
    } finally {
      setDeleteBusy(false);
    }
  }

  const filtered = q.trim() !== '' || priority !== 'all' || firmId !== 'all';

  return (
    <AppLayout page="contacts" userEmail={userEmail}>
      <div className="nt-page">
        <div className="nt-page-head">
          <div>
            <div className="nt-kicker">Directory</div>
            <h1 className="nt-title">People</h1>
            <p className="nt-subtitle">Everyone who can open a door, with the firm and intro path attached.</p>
          </div>
          <Button onClick={openCreate}>Add person</Button>
        </div>

        <div className="nt-toolbar">
          <div className="nt-chips">
            <TextInput
              placeholder="Search people"
              value={q}
              onChange={(e) => setQ(e.currentTarget.value)}
              aria-label="Search contacts"
              w={220}
            />
            <Select
              aria-label="Filter by priority"
              value={priority}
              onChange={(value) => setPriority((value ?? 'all') as Priority | 'all')}
              data={[
                { value: 'all', label: 'All priorities' },
                { value: 'high', label: 'High' },
                { value: 'medium', label: 'Medium' },
                { value: 'low', label: 'Low' },
              ]}
              allowDeselect={false}
              w={150}
            />
            <Select
              aria-label="Filter by firm"
              value={firmId}
              onChange={(value) => setFirmId(value ?? 'all')}
              data={[
                { value: 'all', label: 'All firms' },
                ...firms.map((firm) => ({ value: String(firm.id), label: firm.name })),
              ]}
              searchable
              allowDeselect={false}
              w={200}
            />
          </div>
        </div>

        {error && <ErrorAlert title="Could not load contacts" message={error} onRetry={() => void load()} />}

        {!contacts && !error && (
          <div className="nt-people-grid">
            <SkeletonBlock height={140} />
            <SkeletonBlock height={140} />
            <SkeletonBlock height={140} />
          </div>
        )}

        {contacts && visible.length === 0 && !error && (
          <EmptyState
            title={filtered ? 'No people match those filters' : 'No people yet'}
            body={
              filtered
                ? 'Try a different name, firm, or priority.'
                : 'Add the operators, partners, and classmates worth a follow-up.'
            }
            action={
              filtered ? (
                <button
                  className="nt-chip"
                  type="button"
                  onClick={() => {
                    setQ('');
                    setPriority('all');
                    setFirmId('all');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <Button onClick={openCreate}>Add your first person</Button>
              )
            }
          />
        )}

        {contacts && visible.length > 0 && (
          <div className="nt-people-grid">
            {visible.map((contact) => (
              <article key={contact.id} className="nt-person-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 10, minWidth: 0 }}>
                    <Avatar name={contact.name} />
                    <div style={{ minWidth: 0 }}>
                      <div className="nt-firm-name">{contact.name}</div>
                      <Text size="sm" c="dimmed">
                        {contact.role || 'Role unknown'}
                      </Text>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <PriorityPill priority={contact.priority} />
                    <LinkedInButton contact={contact} />
                  </div>
                </div>
                <div className="nt-firm-meta">
                  {contact.firm_id && firmName.get(contact.firm_id) ? (
                    <a className="nt-pill nt-pill-stage" href={`#/firms/${contact.firm_id}`}>
                      {firmName.get(contact.firm_id)}
                    </a>
                  ) : (
                    contact.company && <span className="nt-pill nt-pill-stage">{contact.company}</span>
                  )}
                </div>
                {contact.where_met && (
                  <Text size="sm" mt={8}>
                    {contact.where_met}
                  </Text>
                )}
                {contact.notes && (
                  <Text size="sm" c="dimmed" mt={6} lineClamp={2}>
                    {contact.notes}
                  </Text>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="nt-chip"
                      type="button"
                      onClick={() => {
                        setEditing(contact);
                        setFormOpen(true);
                      }}
                    >
                      Edit
                    </button>
                    <button className="nt-chip" type="button" onClick={() => setDeleting(contact)}>
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <ContactFormModal
        opened={formOpen}
        contact={editing}
        firms={firms}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
      />

      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title="Delete person" centered size="sm">
        <Stack gap="md">
          <Text size="sm">
            Delete <strong>{deleting?.name}</strong>? This cannot be undone.
          </Text>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="default" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button color="red" loading={deleteBusy} onClick={() => void confirmDelete()}>
              Delete
            </Button>
          </div>
        </Stack>
      </Modal>
    </AppLayout>
  );
}
