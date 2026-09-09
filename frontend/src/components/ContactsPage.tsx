import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Anchor,
  AppShell,
  Badge,
  Button,
  Card,
  Center,
  Container,
  Group,
  Menu,
  Modal,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { ApiError, contactsApi } from '../lib/api';
import { auth } from '../lib/authClient';
import type { Contact, ContactDraft, ListQuery, SortField } from '../lib/types';
import { ContactList } from './ContactList';
import { ContactFormModal } from './ContactFormModal';

const DEFAULT_QUERY: ListQuery = {
  sort: 'created_at',
  order: 'desc',
  priority: 'all',
  q: '',
};

export function ContactsPage({ userEmail }: { userEmail: string }) {
  const [query, setQuery] = useState<ListQuery>(DEFAULT_QUERY);
  const [debouncedSearch] = useDebouncedValue(query.q, 300);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState<Contact | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const effectiveQuery = useMemo(
    () => ({ ...query, q: debouncedSearch }),
    [query.sort, query.order, query.priority, debouncedSearch],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setContacts(await contactsApi.list(effectiveQuery));
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Could not load your contacts. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [effectiveQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(contact: Contact) {
    setEditing(contact);
    setFormOpen(true);
  }

  // Errors propagate to the modal, which renders them inline per field.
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

  /** Clicking the active column flips direction; a new column starts ascending. */
  function handleSort(field: SortField) {
    setQuery((q) =>
      q.sort === field
        ? { ...q, order: q.order === 'asc' ? 'desc' : 'asc' }
        : { ...q, sort: field, order: 'asc' },
    );
  }

  const filtersActive = query.priority !== 'all' || debouncedSearch.trim() !== '';

  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
            <Title order={1} size="h4" style={{ whiteSpace: 'nowrap' }}>
              Networking Tracker
            </Title>
            <Badge variant="light" visibleFrom="xs">
              {contacts.length}
            </Badge>
          </Group>

          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button variant="subtle" size="compact-sm" maw={220}>
                <Text size="sm" truncate>
                  {userEmail}
                </Text>
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => void auth.signOut()}>Sign out</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </AppShell.Header>

      <AppShell.Main>
        <Container size="lg" px={0}>
          <Stack gap="md">
            {/* Toolbar: search, filter, sort, add. Wraps onto multiple rows
                on narrow screens rather than overflowing. */}
            <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
              <Group gap="sm" wrap="wrap" style={{ flex: 1 }}>
                <TextInput
                  placeholder="Search name, company or where you met"
                  value={query.q}
                  onChange={(e) => {
                    // Read the value synchronously. React nulls `currentTarget`
                    // once the handler returns, and a functional updater runs
                    // later — reading it inside the updater throws.
                    const term = e.currentTarget.value;
                    setQuery((q) => ({ ...q, q: term }));
                  }}
                  aria-label="Search contacts"
                  miw={220}
                  style={{ flex: 1 }}
                />
                <Select
                  aria-label="Filter by priority"
                  value={query.priority}
                  onChange={(value) =>
                    setQuery((q) => ({ ...q, priority: (value ?? 'all') as ListQuery['priority'] }))
                  }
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
                  aria-label="Sort by"
                  value={query.sort}
                  onChange={(value) =>
                    setQuery((q) => ({ ...q, sort: (value ?? 'created_at') as SortField }))
                  }
                  data={[
                    { value: 'created_at', label: 'Recently added' },
                    { value: 'name', label: 'Name' },
                    { value: 'company', label: 'Company' },
                    { value: 'priority', label: 'Priority' },
                    { value: 'updated_at', label: 'Recently updated' },
                  ]}
                  allowDeselect={false}
                  w={170}
                />
              </Group>
              <Button onClick={openCreate}>Add contact</Button>
            </Group>

            {/* Loading state */}
            {loading && (
              <Stack gap="xs">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={56} radius="md" />
                ))}
              </Stack>
            )}

            {/* Error state */}
            {!loading && loadError && (
              <Alert color="red" variant="light" title="Could not load contacts" role="alert">
                <Stack gap="sm" align="flex-start">
                  <Text size="sm">{loadError}</Text>
                  <Button size="xs" variant="light" onClick={() => void load()}>
                    Try again
                  </Button>
                </Stack>
              </Alert>
            )}

            {/* Empty states — distinguishes "no contacts yet" from
                "no matches for these filters", which need different actions. */}
            {!loading && !loadError && contacts.length === 0 && (
              <Card withBorder radius="md" padding="xl">
                <Center>
                  <Stack align="center" gap="xs" maw={420}>
                    <Text fw={600}>
                      {filtersActive ? 'No contacts match those filters' : 'No contacts yet'}
                    </Text>
                    <Text size="sm" c="dimmed" ta="center">
                      {filtersActive
                        ? 'Try a different search term or priority.'
                        : 'Add the people you meet at Berkeley so you remember to follow up.'}
                    </Text>
                    {filtersActive ? (
                      <Anchor
                        component="button"
                        type="button"
                        size="sm"
                        onClick={() => setQuery(DEFAULT_QUERY)}
                      >
                        Clear filters
                      </Anchor>
                    ) : (
                      <Button mt="xs" onClick={openCreate}>
                        Add your first contact
                      </Button>
                    )}
                  </Stack>
                </Center>
              </Card>
            )}

            {/* Data */}
            {!loading && !loadError && contacts.length > 0 && (
              <ContactList
                contacts={contacts}
                sort={query.sort}
                order={query.order}
                onSort={handleSort}
                onEdit={openEdit}
                onDelete={setDeleting}
              />
            )}
          </Stack>
        </Container>
      </AppShell.Main>

      <ContactFormModal
        opened={formOpen}
        contact={editing}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
      />

      <Modal
        opened={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete contact"
        centered
        size="sm"
      >
        <Stack gap="md">
          <Text size="sm">
            Delete <strong>{deleting?.name}</strong>? This cannot be undone.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button color="red" loading={deleteBusy} onClick={() => void confirmDelete()}>
              Delete
            </Button>
          </Group>
        </Stack>
      </Modal>
    </AppShell>
  );
}
