import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Select, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, contactsApi, firmsApi } from '../lib/api';
import { BUCKETS, bucketFor, formatDate, today } from '../lib/dates';
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  toOptions,
  type Contact,
  type Firm,
  type FirmDraft,
  type FirmStatus,
  type Priority,
} from '../lib/types';
import { AppLayout } from './AppLayout';
import { CptBadge } from './FirmBadges';
import { FirmFormModal } from './FirmFormModal';
import { EmptyState, ErrorAlert, PriorityPill, SkeletonBlock } from './ui';

type View = 'board' | 'table';
type GroupBy = 'urgency' | 'stage';
type CptFilter = 'all' | 'cpt' | 'non_us';
type SortKey = 'name' | 'status' | 'priority' | 'next_action_on' | 'contacts';

const ACTIVE: FirmStatus[] = ['contacted', 'in_conversation', 'applied', 'interviewing', 'offer'];
const STAGES = Object.keys(STATUS_LABELS) as FirmStatus[];

function dueTone(firm: Firm): 'rose' | 'amber' | undefined {
  const bucket = bucketFor(firm);
  if (bucket === 'Overdue') return 'rose';
  if (bucket === 'Next 7 days') return 'amber';
  return undefined;
}

export function FirmsPage({ userEmail }: { userEmail: string }) {
  const [firms, setFirms] = useState<Firm[] | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<View>('board');
  const [groupBy, setGroupBy] = useState<GroupBy>('urgency');
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<FirmStatus | 'open' | 'all'>('open');
  const [priority, setPriority] = useState<Priority | 'all'>('all');
  const [cpt, setCpt] = useState<CptFilter>('all');
  const [sort, setSort] = useState<SortKey>('next_action_on');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');

  const load = useCallback(async () => {
    setFirms(null);
    setError(null);
    try {
      const [nextFirms, nextContacts] = await Promise.all([
        firmsApi.list({ status: 'all', priority: 'all', eligibility: 'all' }),
        contactsApi.list({ sort: 'name', order: 'asc', priority: 'all', q: '' }),
      ]);
      setFirms(nextFirms);
      setContacts(nextContacts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your firms.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const contactCount = useMemo(() => {
    const counts = new Map<number, number>();
    for (const contact of contacts) {
      if (contact.firm_id === null) continue;
      counts.set(contact.firm_id, (counts.get(contact.firm_id) ?? 0) + 1);
    }
    return counts;
  }, [contacts]);

  const visible = useMemo(() => {
    if (!firms) return [];
    const term = q.trim().toLowerCase();
    return firms.filter((firm) => {
      if (stage === 'open' && firm.status === 'closed') return false;
      if (stage !== 'open' && stage !== 'all' && firm.status !== stage) return false;
      if (priority !== 'all' && firm.priority !== priority) return false;
      if (cpt === 'cpt' && !firm.us_role) return false;
      if (cpt === 'non_us' && firm.us_role) return false;
      if (!term) return true;
      return [firm.name, firm.location, firm.program, firm.next_action, firm.firm_type]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(term));
    });
  }, [firms, q, stage, priority, cpt]);

  const kpis = useMemo(() => {
    const all = firms ?? [];
    const open = all.filter((firm) => firm.status !== 'closed');
    return {
      total: all.length,
      overdue: open.filter((firm) => bucketFor(firm) === 'Overdue').length,
      dueSoon: open.filter((firm) => bucketFor(firm) === 'Next 7 days').length,
      active: open.filter((firm) => ACTIVE.includes(firm.status)).length,
      linked: contacts.filter((contact) => contact.firm_id !== null).length,
    };
  }, [firms, contacts]);

  const sorted = useMemo(() => {
    const copy = [...visible];
    copy.sort((a, b) => {
      const dir = order === 'asc' ? 1 : -1;
      if (sort === 'contacts') return ((contactCount.get(a.id) ?? 0) - (contactCount.get(b.id) ?? 0)) * dir;
      if (sort === 'priority') {
        const rank = { high: 0, medium: 1, low: 2 };
        return (rank[a.priority] - rank[b.priority]) * dir;
      }
      const left = (a[sort] ?? '') as string;
      const right = (b[sort] ?? '') as string;
      return left.localeCompare(right) * dir;
    });
    return copy;
  }, [visible, sort, order, contactCount]);

  const columns = useMemo(() => {
    if (groupBy === 'stage') {
      return STAGES.filter((status) => stage === 'all' || stage === 'open' || status === stage)
        .filter((status) => stage !== 'open' || status !== 'closed')
        .map((status) => ({
          key: status,
          title: STATUS_LABELS[status],
          tone: undefined as 'rose' | 'amber' | undefined,
          firms: visible.filter((firm) => firm.status === status),
        }))
        .filter((column) => column.firms.length > 0 || stage === column.key);
    }
    const buckets = stage === 'all' || stage === 'closed' ? BUCKETS : BUCKETS.filter((bucket) => bucket !== 'Closed');
    return buckets.map((bucket) => ({
      key: bucket,
      title: bucket,
      tone: bucket === 'Overdue' ? ('rose' as const) : bucket === 'Next 7 days' ? ('amber' as const) : undefined,
      firms: visible.filter((firm) => bucketFor(firm) === bucket),
    }));
  }, [groupBy, visible, stage]);

  async function create(draft: FirmDraft) {
    const firm = await firmsApi.create(draft);
    notifications.show({ color: 'green', message: `Added ${firm.name}.` });
    setAdding(false);
    await load();
  }

  function toggleSort(next: SortKey) {
    if (sort === next) setOrder((value) => (value === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(next);
      setOrder('asc');
    }
  }

  const filtered = q.trim() !== '' || stage !== 'open' || priority !== 'all' || cpt !== 'all';

  return (
    <AppLayout page="firms" userEmail={userEmail}>
      <div className="nt-page">
        <div className="nt-page-head">
          <div>
            <div className="nt-kicker">Pipeline</div>
            <h1 className="nt-title">Firms</h1>
            <p className="nt-subtitle">Urgency, stage, and the next conversation in one view.</p>
          </div>
          <Button onClick={() => setAdding(true)}>Add firm</Button>
        </div>

        <div className="nt-kpis">
          <div className="nt-kpi">
            <div className="nt-kpi-label">Total firms</div>
            <div className="nt-kpi-value">{firms ? kpis.total : '—'}</div>
          </div>
          <div className="nt-kpi" data-tone="rose">
            <div className="nt-kpi-label">Overdue / needs action</div>
            <div className="nt-kpi-value">{firms ? kpis.overdue : '—'}</div>
          </div>
          <div className="nt-kpi" data-tone="amber">
            <div className="nt-kpi-label">Due in 7 days</div>
            <div className="nt-kpi-value">{firms ? kpis.dueSoon : '—'}</div>
          </div>
          <div className="nt-kpi" data-tone="emerald">
            <div className="nt-kpi-label">Contacted / active</div>
            <div className="nt-kpi-value">{firms ? kpis.active : '—'}</div>
          </div>
          <div className="nt-kpi">
            <div className="nt-kpi-label">Linked contacts</div>
            <div className="nt-kpi-value">{firms ? kpis.linked : '—'}</div>
          </div>
        </div>

        <div className="nt-toolbar">
          <div className="nt-chips">
            <TextInput
              placeholder="Search firms"
              value={q}
              onChange={(e) => setQ(e.currentTarget.value)}
              aria-label="Search firms"
              w={200}
            />
            <Select
              aria-label="Filter by stage"
              data={[
                { value: 'open', label: 'Open stages' },
                { value: 'all', label: 'All, with closed' },
                ...toOptions(STATUS_LABELS),
              ]}
              value={stage}
              onChange={(value) => value && setStage(value as FirmStatus | 'open' | 'all')}
              allowDeselect={false}
              w={170}
            />
            <Select
              aria-label="Filter by priority"
              data={[{ value: 'all', label: 'Any priority' }, ...toOptions(PRIORITY_LABELS)]}
              value={priority}
              onChange={(value) => value && setPriority(value as Priority | 'all')}
              allowDeselect={false}
              w={150}
            />
            <button className="nt-chip" type="button" aria-pressed={cpt === 'cpt'} onClick={() => setCpt(cpt === 'cpt' ? 'all' : 'cpt')}>
              CPT
            </button>
            <button
              className="nt-chip"
              type="button"
              aria-pressed={cpt === 'non_us'}
              onClick={() => setCpt(cpt === 'non_us' ? 'all' : 'non_us')}
            >
              Non-US
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {view === 'board' && (
              <div className="nt-seg" role="group" aria-label="Group board by">
                <button type="button" aria-pressed={groupBy === 'urgency'} onClick={() => setGroupBy('urgency')}>
                  Urgency
                </button>
                <button type="button" aria-pressed={groupBy === 'stage'} onClick={() => setGroupBy('stage')}>
                  Stage
                </button>
              </div>
            )}
            <div className="nt-seg" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>
                Board
              </button>
              <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
                Table
              </button>
            </div>
          </div>
        </div>

        {error && <ErrorAlert title="Could not load firms" message={error} onRetry={() => void load()} />}

        {!firms && !error && (
          <div style={{ display: 'grid', gap: 10 }}>
            <SkeletonBlock height={88} />
            <SkeletonBlock height={220} />
          </div>
        )}

        {firms && visible.length === 0 && !error && (
          <EmptyState
            title={filtered ? 'No firms match those filters' : 'No firms yet'}
            body={
              filtered
                ? 'Clear search or chips to see the rest of the pipeline.'
                : 'Import a seed file, or add the first firm by hand.'
            }
            action={
              filtered ? (
                <button
                  className="nt-chip"
                  type="button"
                  onClick={() => {
                    setQ('');
                    setStage('open');
                    setPriority('all');
                    setCpt('all');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <Button onClick={() => setAdding(true)}>Add firm</Button>
              )
            }
          />
        )}

        {firms && visible.length > 0 && view === 'board' && (
          <div className="nt-board">
            {columns.map((column) => (
              <section key={column.key} className="nt-col" data-tone={column.tone}>
                <div className="nt-col-head">
                  <div className="nt-col-title">{column.title}</div>
                  <div className="nt-col-count">{column.firms.length}</div>
                </div>
                <div className="nt-col-body">
                  {column.firms.map((firm) => (
                    <a key={firm.id} className="nt-firm-card" href={`#/firms/${firm.id}`}>
                      <div className="nt-firm-name">{firm.name}</div>
                      <div className="nt-firm-meta">
                        <span className="nt-pill nt-pill-stage">{STATUS_LABELS[firm.status]}</span>
                        <PriorityPill priority={firm.priority} />
                        {firm.us_role && <CptBadge />}
                      </div>
                      <div className="nt-next">{firm.next_action ?? 'No next action'}</div>
                      {firm.next_action_on && (
                        <div className="nt-due tabular" data-tone={dueTone(firm)}>
                          {formatDate(firm.next_action_on)}
                          {firm.next_action_on < today() ? ' · overdue' : ''}
                        </div>
                      )}
                      <div className="nt-card-foot">
                        <span>{firm.location ?? 'Location TBD'}</span>
                        <span className="tabular">{contactCount.get(firm.id) ?? 0} people</span>
                      </div>
                    </a>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {firms && visible.length > 0 && view === 'table' && (
          <div className="nt-table-wrap">
            <table className="nt-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" onClick={() => toggleSort('name')}>
                      Firm
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleSort('status')}>
                      Stage
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleSort('priority')}>
                      Priority
                    </button>
                  </th>
                  <th>Next action</th>
                  <th>
                    <button type="button" onClick={() => toggleSort('next_action_on')}>
                      Due
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleSort('contacts')}>
                      People
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((firm) => (
                  <tr key={firm.id} onClick={() => (window.location.hash = `#/firms/${firm.id}`)}>
                    <td>
                      <div className="nt-firm-name">{firm.name}</div>
                      <div className="nt-firm-meta">
                        {firm.us_role && <CptBadge />}
                        {firm.location && <span className="nt-pill nt-pill-stage">{firm.location}</span>}
                      </div>
                    </td>
                    <td>{STATUS_LABELS[firm.status]}</td>
                    <td>
                      <PriorityPill priority={firm.priority} />
                    </td>
                    <td>{firm.next_action ?? '—'}</td>
                    <td className="tabular">
                      {firm.next_action_on ? (
                        <span className="nt-due" data-tone={dueTone(firm)}>
                          {formatDate(firm.next_action_on)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="tabular">{contactCount.get(firm.id) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adding && <FirmFormModal firm={null} onClose={() => setAdding(false)} onSubmit={create} />}
    </AppLayout>
  );
}
