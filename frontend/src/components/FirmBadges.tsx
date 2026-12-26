import { ELIGIBILITY_LABELS, STATUS_LABELS, type Firm } from '../lib/types';
import { PriorityPill } from './ui';

export function CptBadge() {
  return <span className="nt-pill nt-pill-cpt">CPT</span>;
}

export function FirmBadges({ firm }: { firm: Firm }) {
  return (
    <div className="nt-firm-meta">
      <span className="nt-pill nt-pill-stage">{STATUS_LABELS[firm.status]}</span>
      <PriorityPill priority={firm.priority} />
      <span className="nt-pill nt-pill-stage">{ELIGIBILITY_LABELS[firm.eligibility]}</span>
      {firm.us_role && <CptBadge />}
    </div>
  );
}
