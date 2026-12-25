import { useState } from 'react';
import { Alert, Button, Group, Modal, Select, Stack, Text, TextInput } from '@mantine/core';
import { ApiError, firmsApi } from '../lib/api';
import { addDays, today } from '../lib/dates';
import {
  STATUS_LABELS,
  toOptions,
  type ActivityKind,
  type Firm,
  type FirmStatus,
} from '../lib/types';

const ORDER = Object.keys(STATUS_LABELS) as FirmStatus[];
const REACHES: Partial<Record<ActivityKind, FirmStatus>> = {
  email: 'contacted',
  linkedin: 'contacted',
  call: 'in_conversation',
  meeting: 'in_conversation',
  application: 'applied',
};

/** Suggest moving forward only: emailing a firm mid-interview is not a step back. */
function suggestStatus(current: FirmStatus, kind: ActivityKind): FirmStatus {
  const next = REACHES[kind];
  return next && ORDER.indexOf(next) > ORDER.indexOf(current) ? next : current;
}

interface Props {
  firm: Firm;
  kind: ActivityKind;
  /** Called with true when the plan changed. */
  onDone: (changed: boolean) => void;
}

/** Asked right after outreach is logged, so no firm is left without a next step. */
export function FollowUpModal({ firm, kind, onDone }: Props) {
  const [action, setAction] = useState('Follow up');
  const [date, setDate] = useState(() => addDays(today(), 7));
  const [status, setStatus] = useState(() => suggestStatus(firm.status, kind));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await firmsApi.update(firm.id, { next_action: action, next_action_on: date, status });
      onDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the follow-up.');
      setSaving(false);
    }
  }

  return (
    <Modal opened onClose={() => onDone(false)} title="Logged. What is the next step?" centered>
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          {error && (
            <Alert color="red" variant="light" role="alert">
              {error}
            </Alert>
          )}
          {firm.next_action && (
            <Text size="sm" c="dimmed">
              This replaces the current step: {firm.next_action}
            </Text>
          )}
          <TextInput
            label="Next action"
            value={action}
            onChange={(e) => setAction(e.currentTarget.value)}
            data-autofocus
          />
          <TextInput
            label="Date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.currentTarget.value)}
          />
          <Group gap="xs">
            {[3, 7, 14].map((days) => (
              <Button
                key={days}
                size="compact-sm"
                variant="light"
                type="button"
                onClick={() => setDate(addDays(today(), days))}
              >
                In {days} days
              </Button>
            ))}
          </Group>
          <Select
            label="Status"
            data={toOptions(STATUS_LABELS)}
            value={status}
            onChange={(v) => v && setStatus(v as FirmStatus)}
            allowDeselect={false}
          />
          <Group justify="flex-end">
            <Button variant="default" type="button" onClick={() => onDone(false)}>
              Keep current plan
            </Button>
            <Button type="submit" loading={saving}>
              Save next step
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
