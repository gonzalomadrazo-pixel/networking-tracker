import { useSyncExternalStore } from 'react';

/**
 * Three screens do not justify a router dependency. The hash keeps refresh, the
 * back button and bookmarks working: #/contacts, #/firms and #/firms/12.
 */
export type Route = { page: 'contacts' } | { page: 'firms' } | { page: 'firm'; id: number };

export function parseRoute(hash: string): Route {
  const firm = /^#\/firms\/(\d+)$/.exec(hash);
  if (firm) return { page: 'firm', id: Number(firm[1]) };
  return hash === '#/firms' ? { page: 'firms' } : { page: 'contacts' };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash));
}
