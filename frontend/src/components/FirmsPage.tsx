import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Anchor,
  Button,
  Card,
  Container,
  Group,
  Select,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, firmsApi } from '../lib/api';
import { BUCKETS, bucketFor, formatDate } from '../lib/dates';
import {
  ELIGIBILITY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  toOptions,
  type Firm,
  type FirmDraft,
  type FirmQuery,
} from '../lib/types';
import { AppLayout } from './AppLayout';
import { FirmBadges } from './FirmBadges';
import { FirmFormModal } from './FirmFormModal';
import { ImportFirms } from './ImportFirms';

const DEFAULT_QUERY: FirmQuery = { status: 'open', priority: 'all', eligibility: 'all' };

function FirmRow({ firm, overdue }: { firm: Firm; overdue: boolean }) {
  return (
    <Card withBorder radius="md" padding="md">
      <Group justify="space-between" align="flex-start" gap="sm">
        <Stack gap={6} style={{ flex: '1 1 320px', minWidth: 0 }}>
          <Anchor href={`#/firms/${firm.id}`} fw={600}>
            {firm.name}
          </Anchor>
          <FirmBadges firm={firm} />
          {firm.deadline_on && (
            <Text size="xs" c="dimmed">
              Application deadline: {formatDate(firm.deadline_on)}
            </Text>
          )}
        </Stack>
        <Stack gap={2} style={{ flex: '1 1 260px', minWidth: 0 }}>
          <Text size="sm">{firm.next_action ?? 'No next action'}</Text>
          {firm.next_action_on && (
            <Text size="sm" c={overdue ? 'red' : 'dimmed'} fw={overdue ? 600 : undefined}>
              {formatDate(firm.next_action_on)}
            </Text>
          )}
        </Stack>
      </Group>
    </Card>
  );
}

export function FirmsPage({ userEmail }: { userEmail: string }) {
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [firms, setFirms] = useState<Firm[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<'add' | 'import' | null>(null);

  const load = useCallback(async () => {
    setFirms(null);
    setError(null);
    try {
      setFirms(await firmsApi.list(query));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your firms.');
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(draft: FirmDraft) {
    const firm = await firmsApi.create(draft);
    notifications.show({ color: 'green', message: `Added ${firm.name}.` });
    setOpen(null);
    await load();
  }

  const filtered = query.status !== 'open' || query.priority !== 'all' || query.eligibility !== 'all';

  return (
    <AppLayout page="firms" userEmail={userEmail} count={firms?.length ?? 0}>
      <Container size="lg" px={0}>
        <Stack gap="lg">
          <Group justify="space-between" align="flex-end" gap="sm">
            <Group gap="sm">
              <Select
                aria-label="Filter by status"
                data={[
                  { value: 'open', label: 'All open' },
                  { value: 'all', label: 'All, with closed' },
                  ...toOptions(STATUS_LABELS),
                ]}
                value={query.status}
                onChange={(v) => v && setQuery((q) => ({ ...q, status: v as FirmQuery['status'] }))}
                allowDeselect={false}
                w={170}
              />
              <Select
                aria-label="Filter by priority"
                data={[{ value: 'all', label: 'All priorities' }, ...toOptions(PRIORITY_LABELS)]}
                value={query.priority}
                onChange={(v) =>
                  v && setQuery((q) => ({ ...q, priority: v as FirmQuery['priority'] }))
                }
                allowDeselect={false}
                w={150}
              />
              <Select
                aria-label="Filter by eligibility"
                data={[
                  { value: 'all', label: 'Any eligibility' },
                  ...toOptions(ELIGIBILITY_LABELS),
                ]}
                value={query.eligibility}
                onChange={(v) =>
                  v && setQuery((q) => ({ ...q, eligibility: v as FirmQuery['eligibility'] }))
                }
                allowDeselect={false}
                w={170}
              />
            </Group>
            <Group gap="sm">
              <Button variant="default" onClick={() => setOpen('import')}>
                Import
              </Button>
              <Button onClick={() => setOpen('add')}>Add firm</Button>
            </Group>
          </Group>

          {error && (
            <Alert color="red" variant="light" title="Could not load firms" role="alert">
              <Stack gap="sm" align="flex-start">
                <Text size="sm">{error}</Text>
                <Button size="xs" variant="light" onClick={() => void load()}>
                  Try again
                </Button>
              </Stack>
            </Alert>
          )}

          {!firms && !error && (
            <Stack gap="xs">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={72} radius="md" />
              ))}
            </Stack>
          )}

          {firms?.length === 0 && (
            <Card withBorder radius="md" padding="xl">
              <Stack align="center" gap="xs">
                <Text fw={600}>{filtered ? 'No firms match those filters' : 'No firms yet'}</Text>
                {filtered ? (
                  <Anchor component="button" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
                    Clear filters
                  </Anchor>
                ) : (
                  <Text size="sm" c="dimmed" ta="center">
                    Import your seed file, or add a firm by hand.
                  </Text>
                )}
              </Stack>
            </Card>
          )}

          {firms &&
            firms.length > 0 &&
            BUCKETS.map((bucket) => {
              const group = firms.filter((firm) => bucketFor(firm) === bucket);
              if (group.length === 0) return null;
              return (
                <Stack key={bucket} gap="xs" component="section">
                  <Title order={2} size="h5" c={bucket === 'Overdue' ? 'red' : undefined}>
                    {bucket} ({group.length})
                  </Title>
                  {group.map((firm) => (
                    <FirmRow key={firm.id} firm={firm} overdue={bucket === 'Overdue'} />
                  ))}
                </Stack>
              );
            })}
        </Stack>
      </Container>

      {open === 'add' && (
        <FirmFormModal firm={null} onClose={() => setOpen(null)} onSubmit={create} />
      )}
      {open === 'import' && (
        <ImportFirms
          userEmail={userEmail}
          onClose={() => setOpen(null)}
          onImported={() => {
            setOpen(null);
            void load();
          }}
        />
      )}
    </AppLayout>
  );
}
