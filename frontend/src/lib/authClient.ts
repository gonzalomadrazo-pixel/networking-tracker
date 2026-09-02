import { createAuthClient } from '@neondatabase/auth';
import { BetterAuthReactAdapter } from '@neondatabase/auth/react';

const authUrl = import.meta.env.NEXT_PUBLIC_NEON_AUTH_URL;

/**
 * Thrown for a missing or malformed auth URL. Without this check the SDK
 * throws deep inside its own constructor and the app renders a blank page,
 * which is a miserable thing to debug on a fresh clone.
 */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

if (!authUrl) {
  throw new ConfigError(
    'NEXT_PUBLIC_NEON_AUTH_URL is not set. Copy .env.example to .env and add your Neon Auth URL.',
  );
}

try {
  new URL(authUrl);
} catch {
  throw new ConfigError(
    `NEXT_PUBLIC_NEON_AUTH_URL is not a valid URL (got "${authUrl}"). ` +
      'It should look like https://your-project.auth.region.aws.neon.tech',
  );
}

/**
 * Neon Managed Better Auth client.
 *
 * Auth-only on purpose. This app deliberately does NOT create a Data API
 * client in the browser: all database access goes through the Node backend,
 * which forwards this user's JWT so Postgres RLS enforces ownership.
 */
export const auth = createAuthClient(authUrl, {
  adapter: BetterAuthReactAdapter(),
});

/**
 * Current session JWT, or null when signed out.
 *
 * Neon Auth returns the JWT in a `set-auth-jwt` response header and the SDK
 * injects it onto the session object, so reading it means asking for the
 * session. `getSession()` is cached and request-deduplicated by the SDK, so
 * calling this before every API request is cheap.
 *
 * This token is what the backend forwards to the Data API, and its `sub` claim
 * is what auth.user_id() resolves to inside the RLS policies.
 */
export async function getAccessToken(): Promise<string | null> {
  try {
    const session = await auth.getSession();
    // `token` is populated at runtime by the SDK but is not in its public types.
    const data = session?.data as { session?: { token?: string } } | undefined;
    return data?.session?.token ?? null;
  } catch {
    return null;
  }
}
