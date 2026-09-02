import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Group,
  Modal,
  Select,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import { ApiError } from '../lib/api';
import { EMPTY_DRAFT, type Contact, type ContactDraft, type FieldErrors, type Priority } from '../lib/types';

interface Props {
  opened: boolean;
  /** null = creating, a contact = editing. */
  contact: Contact | null;
  onClose: () => void;
  onSubmit: (draft: ContactDraft) => Promise<void>;
}

function toDraft(contact: Contact | null): ContactDraft {
  if (!contact) return { ...EMPTY_DRAFT };
  return {
    name: contact.name,
    company: contact.company ?? '',
    role: contact.role ?? '',
    where_met: contact.where_met ?? '',
    notes: contact.notes ?? '',
    priority: contact.priority,
  };
}

export function ContactFormModal({ opened, contact, onClose, onSubmit }: Props) {
  const [draft, setDraft] = useState<ContactDraft>(toDraft(contact));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset whenever the modal opens for a different contact.
  useEffect(() => {
    if (opened) {
      setDraft(toDraft(contact));
      setErrors({});
      setFormError(null);
    }
  }, [opened, contact]);

  const set = <K extends keyof ContactDraft>(key: K, value: ContactDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    // Clear the field's error as soon as the user edits it.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    setSaving(true);
    try {
      await onSubmit(draft);
    } catch (err) {
      if (err instanceof ApiError) {
        // The backend returns per-field messages; show them inline.
        setErrors(err.fieldErrors);
        const hasFieldErrors = Object.values(err.fieldErrors).some(Boolean);
        if (!hasFieldErrors) setFormError(err.message);
      } else {
        setFormError('Something went wrong. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={contact ? 'Edit contact' : 'Add contact'}
      size="lg"
      // Full-screen on phones, centred dialog on larger screens.
      fullScreen={false}
      centered
    >
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          {formError && (
            <Alert color="red" variant="light" role="alert">
              {formError}
            </Alert>
          )}
          {errors._ && (
            <Alert color="red" variant="light" role="alert">
              {errors._}
            </Alert>
          )}

          <TextInput
            label="Name"
            placeholder="Ada Lovelace"
            value={draft.name}
            onChange={(e) => set('name', e.currentTarget.value)}
            error={errors.name}
            required
            data-autofocus
          />

          <Group grow align="flex-start">
            <TextInput
              label="Company"
              placeholder="Acme Corp"
              value={draft.company}
              onChange={(e) => set('company', e.currentTarget.value)}
              error={errors.company}
            />
            <TextInput
              label="Role"
              placeholder="Product Manager"
              value={draft.role}
              onChange={(e) => set('role', e.currentTarget.value)}
              error={errors.role}
            />
          </Group>

          <Group grow align="flex-start">
            <TextInput
              label="Where you met"
              placeholder="Haas career fair"
              value={draft.where_met}
              onChange={(e) => set('where_met', e.currentTarget.value)}
              error={errors.where_met}
            />
            <Select
              label="Priority"
              data={[
                { value: 'high', label: 'High' },
                { value: 'medium', label: 'Medium' },
                { value: 'low', label: 'Low' },
              ]}
              value={draft.priority}
              onChange={(value) => set('priority', (value ?? 'medium') as Priority)}
              error={errors.priority}
              allowDeselect={false}
            />
          </Group>

          <Textarea
            label="Notes"
            placeholder="What you talked about, what to follow up on…"
            value={draft.notes}
            onChange={(e) => set('notes', e.currentTarget.value)}
            error={errors.notes}
            autosize
            minRows={3}
            maxRows={8}
          />

          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {contact ? 'Save changes' : 'Add contact'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
