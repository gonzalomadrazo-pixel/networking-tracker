import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  Select,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import { ApiError } from '../lib/api';
import {
  ELIGIBILITY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  toOptions,
  type Eligibility,
  type Firm,
  type FirmDraft,
  type FirmStatus,
  type Priority,
} from '../lib/types';

function toDraft(firm: Firm | null): FirmDraft {
  return {
    name: firm?.name ?? '',
    firm_type: firm?.firm_type ?? '',
    location: firm?.location ?? '',
    priority: firm?.priority ?? 'medium',
    status: firm?.status ?? 'to_research',
    eligibility: firm?.eligibility ?? 'unverified',
    program: firm?.program ?? '',
    program_details: firm?.program_details ?? '',
    deadline_on: firm?.deadline_on ?? '',
    timing_note: firm?.timing_note ?? '',
    us_role: firm?.us_role ?? true,
    work_auth_note: firm?.work_auth_note ?? '',
    next_action: firm?.next_action ?? '',
    next_action_on: firm?.next_action_on ?? '',
  };
}

interface Props {
  /** null = creating, a firm = editing. */
  firm: Firm | null;
  onClose: () => void;
  onSubmit: (draft: FirmDraft) => Promise<void>;
}

/** Render this only while open: mounting it is what resets the form. */
export function FirmFormModal({ firm, onClose, onSubmit }: Props) {
  const [draft, setDraft] = useState(() => toDraft(firm));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FirmDraft>(key: K, value: FirmDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  /** Props shared by every plain text field. */
  const text = (key: Exclude<keyof FirmDraft, 'us_role'>) => ({
    value: draft[key],
    error: errors[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(key, e.currentTarget.value),
  });

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await onSubmit(draft);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal opened onClose={onClose} title={firm ? 'Edit firm' : 'Add firm'} size="lg" centered>
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          {formError && (
            <Alert color="red" variant="light" role="alert">
              {formError}
            </Alert>
          )}
          <TextInput label="Name" required data-autofocus {...text('name')} />
          <Group grow align="flex-start">
            <TextInput label="Type" placeholder="Holdco, small PE…" {...text('firm_type')} />
            <TextInput label="Location" {...text('location')} />
          </Group>
          <Group grow align="flex-start">
            <Select
              label="Priority"
              data={toOptions(PRIORITY_LABELS)}
              value={draft.priority}
              onChange={(v) => v && set('priority', v as Priority)}
              allowDeselect={false}
            />
            <Select
              label="Status"
              data={toOptions(STATUS_LABELS)}
              value={draft.status}
              onChange={(v) => v && set('status', v as FirmStatus)}
              allowDeselect={false}
            />
            <Select
              label="Eligibility"
              data={toOptions(ELIGIBILITY_LABELS)}
              value={draft.eligibility}
              onChange={(v) => v && set('eligibility', v as Eligibility)}
              allowDeselect={false}
            />
          </Group>
          <Group grow align="flex-start">
            <TextInput label="Next action" {...text('next_action')} />
            <TextInput label="Next action date" type="date" {...text('next_action_on')} />
          </Group>
          <Group grow align="flex-start">
            <TextInput label="Program" {...text('program')} />
            <TextInput label="Application deadline" type="date" {...text('deadline_on')} />
          </Group>
          <Textarea label="Program details" autosize minRows={2} {...text('program_details')} />
          <TextInput label="Timing note" {...text('timing_note')} />
          <Checkbox
            label="US role (CPT work authorization needed)"
            description="Leave on unless you know the role is outside the US."
            checked={draft.us_role}
            onChange={(e) => set('us_role', e.currentTarget.checked)}
          />
          <TextInput label="Work authorization note" {...text('work_auth_note')} />
          <Group justify="flex-end">
            <Button variant="default" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {firm ? 'Save changes' : 'Add firm'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
