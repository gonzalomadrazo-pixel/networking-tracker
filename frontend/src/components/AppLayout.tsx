import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppShell, Burger, Group, Menu, useComputedColorScheme, useMantineColorScheme } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { auth } from '../lib/authClient';
import { contactsApi, firmsApi } from '../lib/api';
import { go } from '../lib/route';
import type { Contact, Firm } from '../lib/types';
import { Avatar, Icon, MoonIcon, SunIcon } from './ui';

interface Props {
  page: 'contacts' | 'firms' | 'import';
  userEmail: string;
  children: ReactNode;
}

const NAV = [
  { page: 'firms' as const, href: '#/firms', label: 'Pipeline', icon: 'M4 7h16M4 12h10M4 17h13' },
  { page: 'contacts' as const, href: '#/contacts', label: 'People', icon: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6M23 11h-6' },
  { page: 'import' as const, href: '#/import', label: 'Import', icon: 'M12 3v12m0 0 4-4m-4 4-4-4M5 21h14' },
];

export function AppLayout({ page, userEmail, children }: Props) {
  const [opened, { toggle, close }] = useDisclosure();
  const { setColorScheme } = useMantineColorScheme();
  const computed = useComputedColorScheme('light');
  const [query, setQuery] = useState('');
  const [firms, setFirms] = useState<Firm[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);

  useEffect(() => {
    firmsApi
      .list({ status: 'all', priority: 'all', eligibility: 'all' })
      .then(setFirms)
      .catch(() => {});
    contactsApi
      .list({ sort: 'name', order: 'asc', priority: 'all', q: '' })
      .then(setContacts)
      .catch(() => {});
  }, []);

  const hits = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const firmHits = firms
      .filter((firm) => firm.name.toLowerCase().includes(term) || (firm.next_action ?? '').toLowerCase().includes(term))
      .slice(0, 5)
      .map((firm) => ({ key: `f-${firm.id}`, label: firm.name, hint: 'Firm', href: `#/firms/${firm.id}` }));
    const peopleHits = contacts
      .filter((contact) =>
        [contact.name, contact.company, contact.role, contact.where_met]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(term)),
      )
      .slice(0, 5)
      .map((contact) => ({
        key: `c-${contact.id}`,
        label: contact.name,
        hint: contact.role ?? 'Person',
        href: contact.firm_id ? `#/firms/${contact.firm_id}` : '#/contacts',
      }));
    return [...firmHits, ...peopleHits];
  }, [query, firms, contacts]);

  return (
    <AppShell
      className="nt-app"
      header={{ height: 56 }}
      navbar={{ width: 232, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header className="nt-header">
        <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="sm">
          <Group gap="sm" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
            <div className="nt-search">
              <span className="nt-search-icon">
                <Icon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3" />
              </span>
              <input
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                placeholder="Search firms and people"
                aria-label="Search firms and people"
              />
              {hits.length > 0 && (
                <div className="nt-search-results" role="listbox">
                  {hits.map((hit) => (
                    <button
                      key={hit.key}
                      className="nt-search-hit"
                      type="button"
                      onClick={() => {
                        setQuery('');
                        close();
                        go(hit.href);
                      }}
                    >
                      <span>{hit.label}</span>
                      <span className="nt-user-role">{hit.hint}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <button
              className="nt-icon-btn"
              type="button"
              aria-label={computed === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setColorScheme(computed === 'dark' ? 'light' : 'dark')}
            >
              {computed === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar className="nt-sidebar" p="sm">
        <AppShell.Section>
          <div className="nt-brand">
            <div className="nt-mark">P</div>
            <div>
              <div className="nt-brand-name">Pipeline</div>
              <div className="nt-brand-sub">MBA ETA CRM</div>
            </div>
          </div>
        </AppShell.Section>
        <AppShell.Section grow>
          <nav className="nt-nav" aria-label="Main">
            <div className="nt-nav-label">Workspace</div>
            {NAV.map((item) => (
              <a
                key={item.page}
                className="nt-nav-link"
                href={item.href}
                aria-current={item.page === page ? 'page' : undefined}
                onClick={close}
              >
                <Icon d={item.icon} />
                {item.label}
              </a>
            ))}
          </nav>
        </AppShell.Section>
        <AppShell.Section>
          <Menu position="top-start" withinPortal>
            <Menu.Target>
              <button className="nt-user" type="button">
                <Avatar name={userEmail} />
                <span className="nt-user-meta">
                  <div className="nt-user-email">{userEmail}</div>
                  <div className="nt-user-role">Signed in</div>
                </span>
              </button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => void auth.signOut()}>Sign out</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main className="nt-main">{children}</AppShell.Main>
    </AppShell>
  );
}
