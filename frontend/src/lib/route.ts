import { useSyncExternalStore } from 'react';

/**
 * Four screens do not justify a router dependency. The hash keeps refresh, the
 * back button and bookmarks working: #/firms, #/firms/12, #/contacts, #/import.
 */
export type Route =
  | { page: 'contacts' }
  | { page: 'firms' }
  | { page: 'firm'; id: number }
  | { page: 'import' };

export function parseRoute(hash: string): Route {
  const firm = /^#\/firms\/(\d+)$/.exec(hash);
  if (firm) return { page: 'firm', id: Number(firm[1]) };
  if (hash === '#/contacts') return { page: 'contacts' };
  if (hash === '#/import') return { page: 'import' };
  return { page: 'firms' };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash));
}

export function go(hash: string) {
  window.location.hash = hash;
}
