import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Checkbox,
  Code,
  Container,
  Group,
  Select,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, firmsApi } from '../lib/api';
import { formatDate, today } from '../lib/dates';
import {
  ACTIVITY_LABELS,
  toOptions,
  type ActivityDraft,
  type ActivityKind,
  type Contact,
  type FirmDetailData,
  type FirmDraft,
  type IntelDraft,
} from '../lib/types';
import { AppLayout } from './AppLayout';
import { FirmBadges } from './FirmBadges';
import { FirmFormModal } from './FirmFormModal';
import { FollowUpModal } from './FollowUpModal';

const messageFor = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card withBorder radius="md" padding="lg" component="section">
      <Stack gap="md">
        <Title order={3} size="h5">
          {title}
        </Title>
        {children}
      </Stack>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm">{children}</Text>
    </div>
  );
}

/** Handles saving and errors for the two small inline forms. */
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
          <Select
            label="Contact"
            placeholder={contacts.length ? 'Optional' : 'None linked'}
            data={contacts.map((c) => ({ value: String(c.id), label: c.name }))}
            value={draft.contact_id === null ? null : String(draft.contact_id)}
            onChange={(v) => setDraft((d) => ({ ...d, contact_id: v === null ? null : Number(v) }))}
            disabled={contacts.length === 0}
            clearable
          />
        </Group>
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
            Log outreach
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
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [followUp, setFollowUp] = useState<ActivityKind | null>(null);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await firmsApi.get(id));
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
    // A private note is not outreach, so it does not need a follow-up.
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

  const firm = data?.firm;
  const contactName = (contactId: number) =>
    data?.contacts.find((contact) => contact.id === contactId)?.name;

  return (
    <AppLayout page="firms" userEmail={userEmail}>
      <Container size="md" px={0}>
        <Stack gap="md">
          <Anchor href="#/firms" size="sm">
            ← All firms
          </Anchor>

          {error && (
            <Alert color="red" variant="light" title="Could not load this firm" role="alert">
              <Stack gap="sm" align="flex-start">
                <Text size="sm">{error}</Text>
                <Button size="xs" variant="light" onClick={() => void load()}>
                  Try again
                </Button>
              </Stack>
            </Alert>
          )}
          {!data && !error && <Skeleton height={240} radius="md" />}

          {data && firm && (
            <>
              <Group justify="space-between" align="flex-start">
                <Stack gap={6}>
                  <Title order={2} size="h3">
                    {firm.name}
                  </Title>
                  <FirmBadges firm={firm} />
                </Stack>
                <Group gap="xs">
                  <Button variant="default" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                  <Button
                    variant="subtle"
                    color="gray"
                    loading={toggling}
                    onClick={() => void toggleClosed()}
                  >
                    {firm.status === 'closed' ? 'Reopen' : 'Close firm'}
                  </Button>
                </Group>
              </Group>

              {firm.us_role && (
                <Alert color="grape" variant="light" title="US role: CPT work authorization needed">
                  {firm.work_auth_note ?? 'Confirm CPT with your school before accepting an offer.'}
                </Alert>
              )}

              <Section title="Next step">
                <Text>{firm.next_action ?? 'No next action set.'}</Text>
                {firm.next_action_on && (
                  <Text size="sm" fw={600} c={firm.next_action_on < today() ? 'red' : undefined}>
                    {formatDate(firm.next_action_on)}
                  </Text>
                )}
              </Section>

              <Section title="Program">
                <Group gap="xl" align="flex-start">
                  <Fact label="Program">{firm.program ?? 'Unknown'}</Fact>
                  <Fact label="Deadline">
                    {firm.deadline_on ? formatDate(firm.deadline_on) : 'Unknown'}
                  </Fact>
                  <Fact label="Location">{firm.location ?? 'Unknown'}</Fact>
                  <Fact label="Type">{firm.firm_type ?? 'Unknown'}</Fact>
                </Group>
                {firm.program_details && <Text size="sm">{firm.program_details}</Text>}
                {firm.timing_note && <Text size="sm">{firm.timing_note}</Text>}
                {!firm.us_role && firm.work_auth_note && (
                  <Text size="sm">{firm.work_auth_note}</Text>
                )}
                <Text size="xs" c="dimmed">
                  Stable ID: <Code>{firm.slug}</Code>
                </Text>
              </Section>

              <Section title="Outreach">
                <LogOutreach contacts={data.contacts} onLog={log} />
                {data.activities.length === 0 && (
                  <Text size="sm" c="dimmed">
                    Nothing logged yet.
                  </Text>
                )}
                {data.activities.map((activity) => (
                  <div key={activity.id}>
                    <Group gap="xs">
                      <Badge variant="light" size="sm">
                        {ACTIVITY_LABELS[activity.kind]}
                      </Badge>
                      <Text size="xs" c="dimmed">
                        {formatDate(activity.occurred_on)}
                        {activity.contact_id !== null &&
                          contactName(activity.contact_id) &&
                          `, ${contactName(activity.contact_id)}`}
                      </Text>
                    </Group>
                    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                      {activity.summary}
                    </Text>
                  </div>
                ))}
              </Section>

              <Section title="Firm intel">
                {data.intel.map((item) => (
                  <div key={item.id}>
                    <Text size="sm">{item.fact}</Text>
                    <Group gap="xs" mt={4}>
                      <Badge color={item.verified ? 'green' : 'orange'} variant="light" size="sm">
                        {item.verified ? 'Verified' : 'Unverified'}
                      </Badge>
                      {item.source_url && (
                        <Anchor href={item.source_url} target="_blank" rel="noreferrer" size="xs">
                          Source{item.source_date && `, ${formatDate(item.source_date)}`}
                        </Anchor>
                      )}
                      {item.checked_on && (
                        <Text size="xs" c="dimmed">
                          Checked {formatDate(item.checked_on)}
                        </Text>
                      )}
                    </Group>
                  </div>
                ))}
                <AddIntel
                  onAdd={async (draft) => {
                    await firmsApi.addIntel(id, draft);
                    await load();
                  }}
                />
              </Section>

              <Section title="Contacts">
                {data.contacts.length === 0 && (
                  <Text size="sm" c="dimmed">
                    No contacts linked. Open <Anchor href="#/contacts">Contacts</Anchor> and choose
                    this firm on a person.
                  </Text>
                )}
                {data.contacts.map((contact) => (
                  <Group key={contact.id} gap="sm">
                    <Text size="sm" fw={500}>
                      {contact.name}
                    </Text>
                    {contact.role && (
                      <Text size="sm" c="dimmed">
                        {contact.role}
                      </Text>
                    )}
                    {contact.email && (
                      <Anchor href={`mailto:${contact.email}`} size="sm">
                        {contact.email}
                      </Anchor>
                    )}
                    {contact.linkedin_url && (
                      <Anchor href={contact.linkedin_url} target="_blank" rel="noreferrer" size="sm">
                        LinkedIn
                      </Anchor>
                    )}
                  </Group>
                ))}
              </Section>
            </>
          )}
        </Stack>
      </Container>

      {firm && editing && (
        <FirmFormModal firm={firm} onClose={() => setEditing(false)} onSubmit={saveFirm} />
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
