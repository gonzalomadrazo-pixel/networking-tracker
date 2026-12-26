import { useState } from 'react';
import { Alert, Badge, Button, FileInput, Group, List, Modal, Stack, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, firmsApi } from '../lib/api';
import { formatDate } from '../lib/dates';
import type { ImportRow } from '../lib/types';
import { CptBadge } from './FirmBadges';

/**
 * Why this account should not hold the private pipeline, or null if it can.
 * The demo accounts use example.com and their password is in the public README.
 */
function accountProblem(email: string): string | null {
  if (/@example\.(com|org|net)$/i.test(email)) {
    return 'This is a public demo account: anyone can sign in and read it. Sign in with your personal email first.';
  }
  if (/\.edu$/i.test(email)) {
    return 'This is a school account. Sign in with your personal email so you keep access after graduating.';
  }
  return null;
}

interface Props {
  userEmail: string;
  onImported: () => void;
}

/** Choose a local file, preview it, then import. */
export function ImportFirms({ userEmail, onImported }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [firms, setFirms] = useState<unknown>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [error, setError] = useState<{ message: string; problems: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const blocked = accountProblem(userEmail);
  const adding = rows?.filter((row) => row.result === 'add').length ?? 0;
  const skipping = (rows?.length ?? 0) - adding;

  function showError(err: unknown) {
    setError(
      err instanceof ApiError
        ? { message: err.message, problems: err.problems }
        : { message: 'Something went wrong. Please try again.', problems: [] },
    );
  }

  async function choose(next: File | null) {
    setFile(next);
    setFirms(null);
    setRows(null);
    setError(null);
    setPreviewOpen(false);
    if (!next) return;

    let parsed: { firms?: unknown } | null;
    try {
      parsed = JSON.parse(await next.text());
    } catch {
      setError({ message: 'That file is not valid JSON.', problems: [] });
      return;
    }
    setBusy(true);
    try {
      setRows(await firmsApi.import(parsed?.firms, true));
      setFirms(parsed?.firms);
      setPreviewOpen(true);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    setBusy(true);
    setError(null);
    try {
      const result = await firmsApi.import(firms, false);
      const added = result.filter((row) => row.result === 'add').length;
      notifications.show({
        color: 'green',
        message: `Added ${added} firms. Skipped ${result.length - added} you already had.`,
      });
      setPreviewOpen(false);
      onImported();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        Importing into <strong>{userEmail}</strong>. Firms you already have are skipped, never overwritten.
      </Text>
      {blocked ? (
        <Alert color="red" variant="light" title="Wrong account" role="alert">
          {blocked}
        </Alert>
      ) : (
        <FileInput
          label="Seed file"
          description="Choose private/firms.seed.json. Nothing is saved until you confirm."
          placeholder="Choose a JSON file"
          accept="application/json,.json"
          value={file}
          onChange={(next) => void choose(next)}
          disabled={busy}
        />
      )}

      {error && (
        <Alert color="red" variant="light" title={error.message} role="alert">
          {error.problems.length > 0 && (
            <List size="sm">
              {error.problems.map((problem) => (
                <List.Item key={problem}>{problem}</List.Item>
              ))}
            </List>
          )}
        </Alert>
      )}

      {rows && !previewOpen && (
        <Button variant="light" onClick={() => setPreviewOpen(true)}>
          Review preview
        </Button>
      )}

      <Modal
        opened={previewOpen && rows !== null}
        onClose={() => setPreviewOpen(false)}
        title="Import preview"
        size="xl"
        centered
      >
        {rows && (
          <Stack gap="md">
            <Table.ScrollContainer minWidth={640}>
              <Table highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Firm</Table.Th>
                    <Table.Th>Next action</Table.Th>
                    <Table.Th>Facts</Table.Th>
                    <Table.Th>Result</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {rows.map((row) => (
                    <Table.Tr key={row.slug}>
                      <Table.Td>
                        <Stack gap={4} align="flex-start">
                          <Text size="sm" fw={500}>
                            {row.name}
                          </Text>
                          {row.us_role && <CptBadge />}
                        </Stack>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{row.next_action ?? 'None'}</Text>
                        {row.next_action_on && (
                          <Text size="xs" c="dimmed" className="tabular">
                            {formatDate(row.next_action_on)}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" className="tabular">
                          {row.intel_count}
                        </Text>
                        {row.unverified_count > 0 && (
                          <Text size="xs" c="orange">
                            {row.unverified_count} unverified
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Badge color={row.result === 'add' ? 'green' : 'gray'} variant="light">
                          {row.result === 'add' ? 'Will add' : 'Skip'}
                        </Badge>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>

            <Group justify="flex-end">
              <Text size="sm" c="dimmed">
                {adding} to add, {skipping} to skip
              </Text>
              <Button variant="default" onClick={() => setPreviewOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void runImport()} loading={busy} disabled={adding === 0}>
                {adding > 0 ? `Import ${adding} firms` : 'Import'}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
