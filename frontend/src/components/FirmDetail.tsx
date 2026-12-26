import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, contactsApi, firmsApi } from '../lib/api';
import { formatDate, today } from '../lib/dates';
import {
  ACTIVITY_LABELS,
  STATUS_LABELS,
  toOptions,
  type ActivityDraft,
  type ActivityKind,
  type Contact,
  type ContactDraft,
  type FirmDetailData,
  type FirmDraft,
  type FirmStatus,
  type Intel,
  type IntelDraft,
} from '../lib/types';
import { AppLayout } from './AppLayout';
import { CptBadge } from './FirmBadges';
import { ContactFormModal } from './ContactFormModal';
import { FirmFormModal } from './FirmFormModal';
import { FollowUpModal } from './FollowUpModal';
import { Avatar, EmptyState, ErrorAlert, LinkedInButton, PriorityPill, SkeletonBlock } from './ui';

const messageFor = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';

function websiteFromIntel(intel: Intel[]): string | null {
  for (const item of intel) {
    if (!item.source_url) continue;
    try {
      const url = new URL(item.source_url);
      if (!/linkedin\.com$/i.test(url.hostname) && !url.hostname.endsWith('.linkedin.com')) {
        return `${url.protocol}//${url.hostname}`;
      }
    } catch {
      /* ignore malformed source links */
    }
  }
  return null;
}

function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(work: () => Promise<void>) {
    setSaving(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, save };
}

function LogOutreach({
  contacts,
  onLog,
}: {
  contacts: Contact[];
  onLog: (draft: ActivityDraft) => Promise<void>;
}) {
  const empty = (): ActivityDraft => ({
    kind: 'email',
    occurred_on: today(),
    contact_id: null,
    summary: '',
  });
  const [draft, setDraft] = useState(empty);
  const { saving, error, save } = useSave();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void save(async () => {
      await onLog(draft);
      setDraft(empty());
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="sm">
        {error && (
          <Alert color="red" variant="light" role="alert">
            {error}
          </Alert>
        )}
        <Group grow align="flex-start">
          <Select
            label="Type"
            data={toOptions(ACTIVITY_LABELS)}
            value={draft.kind}
            onChange={(v) => v && setDraft((d) => ({ ...d, kind: v as ActivityKind }))}
            allowDeselect={false}
          />
          <TextInput
            label="Date"
            type="date"
            value={draft.occurred_on}
            onChange={(e) => {
              const occurred_on = e.currentTarget.value;
              setDraft((d) => ({ ...d, occurred_on }));
            }}
          />
        </Group>
        <Select
          label="Contact"
          placeholder={contacts.length ? 'Optional' : 'None linked'}
          data={contacts.map((c) => ({ value: String(c.id), label: c.name }))}
          value={draft.contact_id === null ? null : String(draft.contact_id)}
          onChange={(v) => setDraft((d) => ({ ...d, contact_id: v === null ? null : Number(v) }))}
          disabled={contacts.length === 0}
          clearable
        />
        <Textarea
          label="What happened"
          autosize
          minRows={2}
          value={draft.summary}
          onChange={(e) => {
            const summary = e.currentTarget.value;
            setDraft((d) => ({ ...d, summary }));
          }}
        />
        <Group justify="flex-end">
          <Button type="submit" loading={saving} disabled={!draft.summary.trim()}>
            Log activity & set follow-up
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function AddIntel({ onAdd }: { onAdd: (draft: IntelDraft) => Promise<void> }) {
  const empty = (): IntelDraft => ({
    fact: '',
    source_url: '',
    source_date: '',
    checked_on: today(),
    verified: false,
  });
  const [draft, setDraft] = useState(empty);
  const { saving, error, save } = useSave();
  const set = (changes: Partial<IntelDraft>) => setDraft((d) => ({ ...d, ...changes }));

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void save(async () => {
      await onAdd(draft);
      setDraft(empty());
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="sm">
        {error && (
          <Alert color="red" variant="light" role="alert">
            {error}
          </Alert>
        )}
        <Textarea
          label="New fact"
          autosize
          value={draft.fact}
          onChange={(e) => set({ fact: e.currentTarget.value })}
        />
        <Group grow align="flex-start">
          <TextInput
            label="Source link"
            type="url"
            placeholder="https://"
            value={draft.source_url}
            onChange={(e) => set({ source_url: e.currentTarget.value })}
          />
          <TextInput
            label="Source date"
            type="date"
            value={draft.source_date}
            onChange={(e) => set({ source_date: e.currentTarget.value })}
          />
        </Group>
        <Group justify="space-between">
          <Checkbox
            label="I have verified this"
            checked={draft.verified}
            onChange={(e) => set({ verified: e.currentTarget.checked })}
          />
          <Button type="submit" variant="light" loading={saving} disabled={!draft.fact.trim()}>
            Add fact
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function FirmDetail({ id, userEmail }: { id: number; userEmail: string }) {
  const [data, setData] = useState<FirmDetailData | null>(null);
  const [firms, setFirms] = useState<FirmDetailData['firm'][]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [addingPerson, setAddingPerson] = useState(false);
  const [followUp, setFollowUp] = useState<ActivityKind | null>(null);
  const [toggling, setToggling] = useState(false);
  const [savingStage, setSavingStage] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [detail, allFirms] = await Promise.all([
        firmsApi.get(id),
        firmsApi.list({ status: 'all', priority: 'all', eligibility: 'all' }),
      ]);
      setData(detail);
      setFirms(allFirms);
    } catch (err) {
      setError(messageFor(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveFirm(draft: FirmDraft) {
    await firmsApi.update(id, draft);
    notifications.show({ color: 'green', message: 'Saved.' });
    setEditing(false);
    await load();
  }

  async function log(draft: ActivityDraft) {
    await firmsApi.logActivity(id, draft);
    await load();
    if (draft.kind === 'note') notifications.show({ color: 'green', message: 'Note added.' });
    else setFollowUp(draft.kind);
  }

  async function toggleClosed() {
    if (!data) return;
    setToggling(true);
    try {
      const status = data.firm.status === 'closed' ? 'to_research' : 'closed';
      await firmsApi.update(id, { status });
      await load();
    } catch (err) {
      notifications.show({ color: 'red', message: messageFor(err) });
    } finally {
      setToggling(false);
    }
  }

  async function changeStage(status: FirmStatus) {
    setSavingStage(true);
    try {
      await firmsApi.update(id, { status });
      await load();
    } catch (err) {
      notifications.show({ color: 'red', message: messageFor(err) });
    } finally {
      setSavingStage(false);
    }
  }

  async function addPerson(draft: ContactDraft) {
    await contactsApi.create({ ...draft, firm_id: id, company: draft.company || data?.firm.name || '' });
    notifications.show({ color: 'green', message: `Added ${draft.name.trim()}.` });
    setAddingPerson(false);
    await load();
  }

  const firm = data?.firm;
  const website = data ? websiteFromIntel(data.intel) : null;
  const contactName = (contactId: number) => data?.contacts.find((contact) => contact.id === contactId)?.name;
  const overdue = Boolean(firm?.next_action_on && firm.next_action_on < today());

  return (
    <AppLayout page="firms" userEmail={userEmail}>
      <div className="nt-page">
        <a className="nt-back" href="#/firms">
          ← Pipeline
        </a>

        {error && <ErrorAlert title="Could not load this firm" message={error} onRetry={() => void load()} />}
        {!data && !error && <SkeletonBlock height={280} />}

        {data && firm && (
          <>
            <div className="nt-panel" style={{ marginBottom: 14 }}>
              <div className="nt-page-head" style={{ marginBottom: 0 }}>
                <div>
                  <div className="nt-kicker">{firm.firm_type ?? 'Firm'}</div>
                  <h1 className="nt-title">{firm.name}</h1>
                  <p className="nt-subtitle">
                    {[firm.location, firm.program].filter(Boolean).join(' · ') || 'No location or program yet'}
                    {website && (
                      <>
                        {' · '}
                        <Anchor href={website} target="_blank" rel="noreferrer" size="sm">
                          {website.replace(/^https?:\/\//, '')}
                        </Anchor>
                      </>
                    )}
                  </p>
                  <div className="nt-firm-meta" style={{ marginTop: 10 }}>
                    <PriorityPill priority={firm.priority} />
                    {firm.us_role && <CptBadge />}
                    <span className="nt-pill nt-pill-stage">{STATUS_LABELS[firm.status]}</span>
                  </div>
                </div>
                <Group gap="xs">
                  <Select
                    aria-label="Stage"
                    data={toOptions(STATUS_LABELS)}
                    value={firm.status}
                    onChange={(value) => value && void changeStage(value as FirmStatus)}
                    allowDeselect={false}
                    disabled={savingStage}
                    w={180}
                  />
                  <Button variant="default" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                  <Button variant="subtle" color="gray" loading={toggling} onClick={() => void toggleClosed()}>
                    {firm.status === 'closed' ? 'Reopen' : 'Close firm'}
                  </Button>
                </Group>
              </div>
              <div style={{ marginTop: 14 }}>
                <Text size="sm">{firm.next_action ?? 'No next action set.'}</Text>
                {firm.next_action_on && (
                  <div className="nt-due tabular" data-tone={overdue ? 'rose' : undefined}>
                    {formatDate(firm.next_action_on)}
                    {overdue ? ' · overdue' : ''}
                  </div>
                )}
              </div>
              {firm.us_role && (
                <Alert color="indigo" variant="light" mt="md" title="US role: CPT work authorization needed">
                  {firm.work_auth_note ?? 'Confirm CPT with your school before accepting an offer.'}
                </Alert>
              )}
            </div>

            <div className="nt-detail">
              <div style={{ display: 'grid', gap: 14 }}>
                <section className="nt-panel">
                  <div className="nt-panel-head">
                    <h2>People to contact</h2>
                    <Button size="compact-sm" variant="light" onClick={() => setAddingPerson(true)}>
                      + Add person
                    </Button>
                  </div>
                  {data.contacts.length === 0 && (
                    <EmptyState
                      title="No people linked"
                      body="Add someone at this firm so outreach has a name attached."
                    />
                  )}
                  {data.contacts.map((contact) => (
                    <div key={contact.id} className="nt-person">
                      <Avatar name={contact.name} />
                      <div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <div className="nt-firm-name">{contact.name}</div>
                          <LinkedInButton contact={contact} />
                        </div>
                        <Text size="sm" c="dimmed">
                          {[contact.role, contact.where_met].filter(Boolean).join(' · ') || 'Role unknown'}
                        </Text>
                        {contact.notes && (
                          <Text size="sm" mt={4} lineClamp={2}>
                            {contact.notes}
                          </Text>
                        )}
                        <div className="nt-firm-meta">
                          <PriorityPill priority={contact.priority} />
                        </div>
                      </div>
                      <span />
                    </div>
                  ))}
                </section>

                <section className="nt-panel">
                  <div className="nt-panel-head">
                    <h2>Sourced intel</h2>
                  </div>
                  {data.intel.length === 0 && (
                    <Text size="sm" c="dimmed" mb="sm">
                      No facts recorded yet.
                    </Text>
                  )}
                  {data.intel.map((item) => (
                    <div key={item.id} className="nt-intel">
                      <div className="nt-firm-meta" style={{ marginTop: 0, marginBottom: 6 }}>
                        <span className={`nt-pill ${item.verified ? 'nt-pill-ok' : 'nt-pill-warn'}`}>
                          {item.verified ? 'Verified' : 'Unverified'}
                        </span>
                      </div>
                      <Text size="sm">{item.fact}</Text>
                      <Group gap="xs" mt={6}>
                        {item.source_url && (
                          <Anchor href={item.source_url} target="_blank" rel="noreferrer" size="xs">
                            Source{item.source_date ? `, ${formatDate(item.source_date)}` : ''}
                          </Anchor>
                        )}
                        {item.checked_on && (
                          <Text size="xs" c="dimmed" className="tabular">
                            Checked {formatDate(item.checked_on)}
                          </Text>
                        )}
                      </Group>
                    </div>
                  ))}
                  <div style={{ marginTop: 12 }}>
                    <AddIntel
                      onAdd={async (draft) => {
                        await firmsApi.addIntel(id, draft);
                        await load();
                      }}
                    />
                  </div>
                </section>
              </div>

              <section className="nt-panel">
                <div className="nt-panel-head">
                  <h2>Outreach & activity</h2>
                </div>
                <LogOutreach contacts={data.contacts} onLog={log} />
                {data.activities.length === 0 && (
                  <Text size="sm" c="dimmed" mt="md">
                    Nothing logged yet.
                  </Text>
                )}
                <div className="nt-timeline">
                  {data.activities.map((activity, index) => (
                    <div key={activity.id} className="nt-event">
                      <div className="nt-event-rail">
                        <div className="nt-event-dot" />
                        {index < data.activities.length - 1 && <div className="nt-event-line" />}
                      </div>
                      <div className="nt-event-body">
                        <Group gap="xs">
                          <span className="nt-pill nt-pill-stage">{ACTIVITY_LABELS[activity.kind]}</span>
                          <Text size="xs" c="dimmed" className="tabular">
                            {formatDate(activity.occurred_on)}
                            {activity.contact_id !== null && contactName(activity.contact_id)
                              ? ` · ${contactName(activity.contact_id)}`
                              : ''}
                          </Text>
                        </Group>
                        <Text size="sm" mt={4} style={{ whiteSpace: 'pre-wrap' }}>
                          {activity.summary}
                        </Text>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </div>

      {firm && editing && <FirmFormModal firm={firm} onClose={() => setEditing(false)} onSubmit={saveFirm} />}
      {firm && addingPerson && (
        <ContactFormModal
          opened
          contact={null}
          firms={firms}
          presetFirmId={id}
          onClose={() => setAddingPerson(false)}
          onSubmit={addPerson}
        />
      )}
      {firm && followUp && (
        <FollowUpModal
          firm={firm}
          kind={followUp}
          onDone={(changed) => {
            setFollowUp(null);
            if (changed) void load();
          }}
        />
      )}
    </AppLayout>
  );
}
