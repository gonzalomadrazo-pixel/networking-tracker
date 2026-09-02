import { ActionIcon, Badge, Card, Group, Stack, Table, Text, Tooltip } from '@mantine/core';
import type { Contact, Priority, SortField } from '../lib/types';

const PRIORITY_COLOR: Record<Priority, string> = {
  high: 'red',
  medium: 'yellow',
  low: 'gray',
};

interface Props {
  contacts: Contact[];
  sort: SortField;
  order: 'asc' | 'desc';
  onSort: (field: SortField) => void;
  onEdit: (contact: Contact) => void;
  onDelete: (contact: Contact) => void;
}

function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <Badge color={PRIORITY_COLOR[priority]} variant="light" size="sm">
      {priority}
    </Badge>
  );
}

function EditDeleteButtons({
  contact,
  onEdit,
  onDelete,
}: Pick<Props, 'onEdit' | 'onDelete'> & { contact: Contact }) {
  return (
    <Group gap="xs" wrap="nowrap">
      <Tooltip label="Edit">
        <ActionIcon
          variant="subtle"
          aria-label={`Edit ${contact.name}`}
          onClick={() => onEdit(contact)}
        >
          ✎
        </ActionIcon>
      </Tooltip>
      <Tooltip label="Delete">
        <ActionIcon
          variant="subtle"
          color="red"
          aria-label={`Delete ${contact.name}`}
          onClick={() => onDelete(contact)}
        >
          ✕
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}

const COLUMNS: { field: SortField; label: string }[] = [
  { field: 'name', label: 'Name' },
  { field: 'company', label: 'Company' },
  { field: 'role', label: 'Role' },
  { field: 'where_met', label: 'Where met' },
  { field: 'priority', label: 'Priority' },
];

export function ContactList({ contacts, sort, order, onSort, onEdit, onDelete }: Props) {
  return (
    <>
      {/* Desktop: a sortable table. */}
      <Table.ScrollContainer minWidth={720} visibleFrom="sm">
        <Table highlightOnHover verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              {COLUMNS.map(({ field, label }) => (
                <Table.Th key={field}>
                  <Text
                    component="button"
                    type="button"
                    onClick={() => onSort(field)}
                    fw={600}
                    size="sm"
                    style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
                    aria-label={`Sort by ${label}`}
                  >
                    {label}
                    {sort === field ? (order === 'asc' ? ' ▲' : ' ▼') : ''}
                  </Text>
                </Table.Th>
              ))}
              <Table.Th w={100}>Actions</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {contacts.map((contact) => (
              <Table.Tr key={contact.id}>
                <Table.Td>
                  <Stack gap={2}>
                    <Text fw={500}>{contact.name}</Text>
                    {contact.notes && (
                      <Text size="xs" c="dimmed" lineClamp={1}>
                        {contact.notes}
                      </Text>
                    )}
                  </Stack>
                </Table.Td>
                <Table.Td>{contact.company || <Text c="dimmed">—</Text>}</Table.Td>
                <Table.Td>{contact.role || <Text c="dimmed">—</Text>}</Table.Td>
                <Table.Td>{contact.where_met || <Text c="dimmed">—</Text>}</Table.Td>
                <Table.Td>
                  <PriorityBadge priority={contact.priority} />
                </Table.Td>
                <Table.Td>
                  <EditDeleteButtons contact={contact} onEdit={onEdit} onDelete={onDelete} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      {/* Mobile: the same data as stacked cards, since a 6-column table is
          unusable on a phone. */}
      <Stack gap="sm" hiddenFrom="sm">
        {contacts.map((contact) => (
          <Card key={contact.id} withBorder radius="md" padding="md">
            <Stack gap="xs">
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Stack gap={2} style={{ minWidth: 0 }}>
                  <Text fw={600}>{contact.name}</Text>
                  {(contact.role || contact.company) && (
                    <Text size="sm" c="dimmed">
                      {[contact.role, contact.company].filter(Boolean).join(' · ')}
                    </Text>
                  )}
                </Stack>
                <PriorityBadge priority={contact.priority} />
              </Group>

              {contact.where_met && (
                <Text size="sm">
                  <Text span c="dimmed">
                    Met at:{' '}
                  </Text>
                  {contact.where_met}
                </Text>
              )}
              {contact.notes && (
                <Text size="sm" c="dimmed" lineClamp={3}>
                  {contact.notes}
                </Text>
              )}

              <Group justify="flex-end">
                <EditDeleteButtons contact={contact} onEdit={onEdit} onDelete={onDelete} />
              </Group>
            </Stack>
          </Card>
        ))}
      </Stack>
    </>
  );
}
