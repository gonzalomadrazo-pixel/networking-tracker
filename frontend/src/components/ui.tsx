import type { ReactNode } from 'react';
import { initials, linkedInUrl } from '../lib/linkedin';
import type { Contact, Priority } from '../lib/types';
import { PRIORITY_LABELS } from '../lib/types';

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span className="nt-avatar" style={{ width: size, height: size }} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function PriorityPill({ priority }: { priority: Priority }) {
  return <span className={`nt-pill nt-pill-${priority}`}>{PRIORITY_LABELS[priority]}</span>;
}

export function LinkedInButton({ contact }: { contact: Contact }) {
  const href = linkedInUrl(contact);
  if (!href) return null;
  return (
    <a className="nt-linkedin" href={href} target="_blank" rel="noreferrer">
      LinkedIn
    </a>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="nt-empty">
      <p className="nt-firm-name">{title}</p>
      <p className="nt-subtitle">{body}</p>
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function ErrorAlert({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="nt-error" role="alert">
      <p className="nt-firm-name">{title}</p>
      <p className="nt-subtitle">{message}</p>
      {onRetry && (
        <button className="nt-chip" style={{ marginTop: 12 }} type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function SkeletonBlock({ height }: { height: number }) {
  return <div className="nt-skel" style={{ height }} />;
}

export function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg className="nt-nav-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 3v1.6M12 19.4V21M4.9 4.9l1.1 1.1M18 18l1.1 1.1M3 12h1.6M19.4 12H21M4.9 19.1 6 18M18 6l1.1-1.1"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M16.5 13.2A6.4 6.4 0 0 1 10.8 4.8 7.2 7.2 0 1 0 19.2 14a6.3 6.3 0 0 1-2.7-.8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
