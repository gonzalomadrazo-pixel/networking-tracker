import { Badge, Group } from '@mantine/core';
import {
  ELIGIBILITY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Eligibility,
  type Firm,
  type Priority,
} from '../lib/types';

const PRIORITY_COLOR: Record<Priority, string> = { high: 'red', medium: 'yellow', low: 'gray' };
const ELIGIBILITY_COLOR: Record<Eligibility, string> = {
  mba_open: 'green',
  unverified: 'orange',
  direct_outreach: 'blue',
  not_eligible: 'gray',
};

/** Shown for every US role, so work authorization is never an afterthought. */
export function CptBadge() {
  return (
    <Badge color="grape" variant="filled" size="sm">
      US role: CPT needed
    </Badge>
  );
}

export function FirmBadges({ firm }: { firm: Firm }) {
  return (
    <Group gap={6}>
      <Badge color={PRIORITY_COLOR[firm.priority]} variant="light" size="sm">
        {PRIORITY_LABELS[firm.priority]}
      </Badge>
      <Badge variant="outline" size="sm">
        {STATUS_LABELS[firm.status]}
      </Badge>
      <Badge color={ELIGIBILITY_COLOR[firm.eligibility]} variant="light" size="sm">
        {ELIGIBILITY_LABELS[firm.eligibility]}
      </Badge>
      {firm.us_role && <CptBadge />}
    </Group>
  );
}
