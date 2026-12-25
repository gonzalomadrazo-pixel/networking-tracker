import type { ReactNode } from 'react';
import { AppShell, Badge, Button, Group, Menu, Text, Title } from '@mantine/core';
import { auth } from '../lib/authClient';

interface Props {
  page: 'contacts' | 'firms';
  userEmail: string;
  /** Number of rows on screen, shown next to the title. */
  count?: number;
  children: ReactNode;
}

const PAGES = [
  { page: 'firms', label: 'Firms' },
  { page: 'contacts', label: 'Contacts' },
] as const;

/** Header, navigation and account menu shared by every signed-in screen. */
export function AppLayout({ page, userEmail, count, children }: Props) {
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="xs">
          <Group gap="xs" wrap="nowrap">
            <Title order={1} size="h4" style={{ whiteSpace: 'nowrap' }} visibleFrom="sm">
              Networking Tracker
            </Title>
            {count !== undefined && (
              <Badge variant="light" visibleFrom="sm">
                {count}
              </Badge>
            )}
            <Group component="nav" gap={4} wrap="nowrap" aria-label="Main">
              {PAGES.map((item) => (
                <Button
                  key={item.page}
                  component="a"
                  href={`#/${item.page}`}
                  size="compact-sm"
                  variant={item.page === page ? 'light' : 'subtle'}
                  aria-current={item.page === page ? 'page' : undefined}
                >
                  {item.label}
                </Button>
              ))}
            </Group>
          </Group>

          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button variant="subtle" size="compact-sm" maw={220} style={{ minWidth: 0 }}>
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

      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  );
}
