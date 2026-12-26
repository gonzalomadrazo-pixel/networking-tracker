# Networking Tracker

A private contact tracker for the people you meet around Berkeley. Sign up, add the people worth staying in touch with — name, company, role, where you met, notes, and a priority — then sort and filter them as the list grows. Every user sees only their own contacts, and that guarantee is enforced by Postgres Row Level Security rather than by application code: the API server never holds a database password, it forwards each user's JWT to the Neon Data API so the database itself decides which rows exist for that caller.

**Live app:** https://frontend-nine-sage-ssp4ykzkuf.vercel.app
**API:** https://backend-two-chi-31.vercel.app

Sign in with the demo account `test-a@example.com` / `TestPassword123!`, or
create your own. A second demo account, `test-b@example.com`, exists so the
two-account privacy test below can be reproduced against the live site.

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Database schema](#database-schema)
- [Authentication and RLS ownership](#authentication-and-rls-ownership)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)

---

## Features

- Email and password sign-up, sign-in, and sign-out via Neon Managed Better Auth
- A private contact list — each user sees only their own rows
- Create, view, edit, and delete contacts
- Fields: name, company, role, where you met, notes, priority
- Priority restricted to `high` / `medium` / `low`, enforced in three places (UI, API, database)
- Sort by name, company, priority, recently added, or recently updated
- Filter by priority, and free-text search across name, company, and where you met
- **Firm pipeline:** firms grouped by next action (Overdue, Next 7 days, Later, No date), each with sourced intel, linked contacts and an outreach log that asks for the next follow-up
- Every US role carries a CPT work-authorization flag unless it is explicitly marked as outside the US
- JSON import with a preview; firms you already have are skipped, never overwritten
- Contacts persist across refresh and across devices — they live in Neon Postgres
- Distinct loading, empty, success, and error states
- Responsive: a sortable table on desktop, stacked cards on mobile
- Light and dark themes, following the operating system

---

## Screenshots

| Sign in | Sign up |
|---|---|
| ![Sign in](docs/signin.png) | ![Sign up](docs/signup.png) |

**Contact list** — sortable table, priority badges, search and filter controls:

![Contact list](docs/contacts.png)

**Invalid input fails safely** — submitting a blank name returns a 400 from the
API and the message is rendered inline against the field. Nothing is written:

![Validation error](docs/validation-error.png)

**Mobile** — the table is replaced by stacked cards below the `sm` breakpoint:

<img src="docs/mobile.png" alt="Mobile layout" width="320">

## Technology stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript | A plain SPA keeps the frontend genuinely separate from the backend — no shared runtime, no server components blurring the boundary. |
| Component system | Mantine 9 | A real component library rather than a utility framework, with accessible primitives (`Table`, `Modal`, `Select`, `Skeleton`, `Alert`) and responsive props that map directly onto the loading / empty / success / error states this app needs. |
| Backend | Node + Express (ESM) | Small, explicit, and dependency-light. No build step, which keeps both the test run and the serverless deploy simple. |
| Tests | Node's built-in test runner | No test framework dependency at all — `node --test` ships with Node 20+. |
| Database | Neon Postgres | Serverless Postgres with Row Level Security, the feature this app's security model rests on. |
| Auth | Neon Managed Better Auth | Issues the JWTs whose `sub` claim drives `auth.user_id()` in the RLS policies. |
| Data access | Neon Data API (PostgREST-compatible) | Lets the API server act **as the signed-in user** instead of as a privileged database role. |
| Hosting | Vercel | Two independent projects from one repository. |

**Frontend and backend are deliberately not integrated.** They have separate `package.json` files, separate dependencies, separate builds, separate tests, and separate Vercel projects. Neither imports from the other; they communicate only over HTTP.

---

## Architecture

```
┌───────────────────────┐
│  React SPA (Vercel)   │
│  frontend/            │
└───────────┬───────────┘
            │  1. sign in / sign up / sign out
            │     ────────────────────────────────────────►  ┌──────────────────────┐
            │                                                │ Neon Managed         │
            │  2. JWT (set-auth-jwt header)                  │ Better Auth          │
            │     ◄────────────────────────────────────────  └──────────────────────┘
            │
            │  3. GET/POST/PATCH/DELETE /api/contacts
            │     Authorization: Bearer <JWT>
            ▼
┌───────────────────────┐
│ Node/Express (Vercel) │   validates input
│ backend/              │   allowlists sort + filter params
└───────────┬───────────┘   strips id / user_id from bodies
            │
            │  4. same Bearer JWT forwarded, unchanged
            ▼
┌─────────────────────────────────────────────────────┐
│ Neon Data API (PostgREST)                           │
│   verifies the JWT                                  │
│   switches Postgres to the `authenticated` role     │
│   exposes the JWT `sub` claim as auth.user_id()     │
└───────────┬─────────────────────────────────────────┘
            ▼
┌─────────────────────────────────────────────────────┐
│ Neon Postgres — contacts table                      │
│   RLS policies filter every row by user_id          │
│   CHECK constraints reject invalid data             │
└─────────────────────────────────────────────────────┘
```

### Request flow, in words

1. The browser signs in against Neon Managed Better Auth and receives a JWT.
2. Every call to the API carries that JWT in an `Authorization: Bearer` header.
3. Express validates the payload, rejects anything malformed, and translates the query string into safe PostgREST parameters drawn from a fixed allowlist.
4. Express forwards **the same JWT** to the Data API. It attaches no credentials of its own.
5. Postgres runs the query as the `authenticated` role, with `auth.user_id()` bound to that user, and the RLS policies restrict every row touched.

### The central security decision

The backend does **not** connect to Postgres with `DATABASE_URL`.

That connection role is the table owner, and **the table owner bypasses RLS**. Had the backend used it, ownership would depend entirely on remembering a `WHERE user_id = ...` clause in every query — and one forgotten clause is a cross-tenant data leak.

Forwarding the user's JWT instead means:

- The database, not the API server, decides which rows exist for a caller.
- A bug in the route layer cannot leak another user's contacts.
- `DATABASE_URL` is read by no application code at all. It exists only so a developer can apply `db/schema.sql`.

The [two-account test](#2-two-account-privacy-test) demonstrates this by attacking the Data API **directly**, bypassing the Express server entirely. The attempts still fail, which is the point: the boundary is in Postgres.

---

## Database schema

The original table is `contacts`, with DDL in [`db/schema.sql`](db/schema.sql). The firm pipeline adds three more in [`db/migrations/001_firm_pipeline.sql`](db/migrations/001_firm_pipeline.sql), described [below](#firm-pipeline-tables).

| Column | Type | Notes |
|---|---|---|
| `id` | `bigint` | Primary key, generated by default as identity |
| `user_id` | `text` | **`NOT NULL DEFAULT (auth.user_id())`** — the ownership column. Filled by the database from the caller's JWT; never sent by the client. |
| `name` | `text` | `NOT NULL`. Must be non-blank after trimming. |
| `company` | `text` | Nullable |
| `role` | `text` | Nullable. Quoted in DDL — `role` is a Postgres keyword. |
| `where_met` | `text` | Nullable — where you met the person |
| `notes` | `text` | Nullable, max 2000 characters |
| `priority` | `text` | `NOT NULL DEFAULT 'medium'`, restricted to `high` / `medium` / `low` |
| `priority_rank` | `int` | Generated: `high`→1, `medium`→2, `low`→3 |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()`, maintained by a trigger |

**Why `priority_rank` exists.** Sorting on `priority` alphabetically returns high, **low**, medium — which is wrong. The generated column gives the correct semantic order, and the API maps a request to sort by `priority` onto `priority_rank`.

### Constraints — the trusted validation layer

```sql
constraint contacts_name_not_blank  check (length(btrim(name)) > 0)
constraint contacts_name_max_len    check (length(name) <= 120)
constraint contacts_priority_valid  check (priority in ('high', 'medium', 'low'))
constraint contacts_notes_max_len   check (notes is null or length(notes) <= 2000)
```

These run inside the database, so they hold even if the API server is bypassed. The API's own validation exists to return friendly, per-field messages — not because it is the last line of defence.

### Firm pipeline tables

| Table | Holds |
|---|---|
| `firms` | One row per firm: status, priority, eligibility, program, deadline, `us_role`, next action and its date. `slug` is a stable ID, unique per user, that the API never changes. |
| `firm_intel` | One fact per row, with source, source date, date checked and `verified` (default `false`) |
| `activities` | Outreach history, optionally linked to a contact |

`contacts` also gains nullable `firm_id`, `email` and `linkedin_url`.

- **Same ownership rule.** Each table has the same RLS checks as `contacts`.
- **Closed, not deleted.** There is no delete route, and the database grants no `DELETE` on these tables. A finished firm gets status `closed`.
- **No cross-user links.** Foreign keys are checked without RLS, so a plain `firm_id` could point at someone else's firm. The keys include `user_id`, which makes that impossible.
- **Atomic import.** `import_firms()` adds firms and their intel in one statement, running as the caller with RLS in force.

---

## Authentication and RLS ownership

Neon Managed Better Auth stores users and sessions in the `neon_auth` schema and issues a JWT per session. The Data API verifies that JWT and exposes its `sub` claim to SQL as `auth.user_id()`.

RLS is enabled on `contacts`, with **four separate policies** — one per operation, rather than a single `FOR ALL`:

```sql
alter table contacts enable row level security;

create policy contacts_select_own on contacts for select to authenticated
  using ((select auth.user_id()) = user_id);

create policy contacts_insert_own on contacts for insert to authenticated
  with check ((select auth.user_id()) = user_id);

create policy contacts_update_own on contacts for update to authenticated
  using ((select auth.user_id()) = user_id)
  with check ((select auth.user_id()) = user_id);

create policy contacts_delete_own on contacts for delete to authenticated
  using ((select auth.user_id()) = user_id);
```

**The ownership rule, in one sentence:** a row is visible or modifiable only when its `user_id` equals the `sub` claim of the JWT on the current request.

**`USING` versus `WITH CHECK` on `UPDATE`.** These do different jobs, and the update policy needs both:

- `USING` decides **which rows you may target** — only your own.
- `WITH CHECK` decides **what those rows may become** — still yours.

Without `WITH CHECK`, a user could target their own row (passing `USING`) and rewrite its `user_id` to someone else's, handing the row away. With it, the modified row must still satisfy the ownership test, so the reassignment is rejected. The same `WITH CHECK` on the insert policy stops a client planting a row in another user's account.

Defence in depth on top of RLS: the API strips `id` and `user_id` from every request body, so a client cannot even attempt to set ownership.

Anonymous callers get nothing — no grants are issued to the `anonymous` role.

---

## Local setup

**Prerequisites:** Node 20 or newer, and a Neon project with Managed Better Auth and the Data API enabled (in an **AWS** region — Managed Better Auth does not support Azure).

```bash
git clone <this-repo-url>
cd networking-tracker
```

### 1. Apply the database schema

Open the Neon Console → SQL Editor, paste the contents of [`db/schema.sql`](db/schema.sql), and run it. This creates the table, constraints, RLS policies, and grants. Then run [`db/migrations/001_firm_pipeline.sql`](db/migrations/001_firm_pipeline.sql) and refresh the Data API schema cache.

> **Existing database?** Never re-run `db/schema.sql`: it starts by dropping `contacts`. Run only the migration, which adds and never drops, and try it on a Neon branch first. Apply it **before** deploying the backend, which reads the new contact columns.

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env     # then fill in your Neon URLs
npm run dev              # http://localhost:3001
```

### 3. Frontend

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env     # then fill in your Neon URLs
npm run dev              # http://localhost:5173
```

Open http://localhost:5173 and create an account.

---

## Environment variables

Both `.env.example` files contain placeholder values only. Real `.env` files are gitignored and have never been committed.

### `frontend/.env`

| Variable | Secret? | Purpose |
|---|---|---|
| `NEXT_PUBLIC_NEON_AUTH_URL` | No | Neon Managed Better Auth endpoint |
| `NEXT_PUBLIC_NEON_DATA_API_URL` | No | Neon Data API endpoint |
| `VITE_API_BASE_URL` | No | Base URL of the Express backend |

Everything here is inlined into the browser bundle, so **no secret may ever appear in this file**. Both Neon URLs are safe to expose: they are protected by JWT verification and RLS.

> **A note on the `NEXT_PUBLIC_` prefix.** These names come from the assignment specification, which assumed Next.js. This frontend is Vite, which only exposes `VITE_*` to client code by default. Rather than rename the variables, `vite.config.ts` widens the prefix list:
> ```ts
> envPrefix: ['VITE_', 'NEXT_PUBLIC_']
> ```
> The specified names are preserved and Vite reads them.

### `backend/.env`

| Variable | Secret? | Purpose |
|---|---|---|
| `NEON_DATA_API_URL` | No | Where the forwarded JWT is sent |
| `NEON_AUTH_BASE_URL` | No | Used by the privacy-test script to sign in the two test accounts |
| `CORS_ORIGIN` | No | Comma-separated list of allowed browser origins |
| `PORT` | No | Local port (Vercel sets this itself) |
| `DATABASE_URL` | **Yes — server-only** | **Read by no application code.** Present only so a developer can apply `db/schema.sql`. Never sent to a browser, never committed. |

---

## Testing

### 1. Automated validation tests

```bash
cd backend && npm test
```

57 tests using Node's built-in runner, covering validation and the firm routes (with a stubbed Data API). One checks a private seed file and is skipped when that file is absent. They are deterministic — no network, no database — so they run on a fresh clone before any Neon project exists.

They verify:

- **Required name** — missing, empty, whitespace-only, non-string, and over-length names are all rejected
- **Priority vocabulary** — `high` / `medium` / `low` accepted; `urgent`, `HIGH`, `High`, `''`, `'medium '`, numbers and booleans rejected; defaults to `medium` on create but not on partial update
- **Ownership cannot be forged** — `user_id`, `id`, `created_at`, `updated_at` and `priority_rank` are stripped from any payload, and unknown fields are dropped entirely
- **Optional fields** — trimmed, length-capped, and cleared to `NULL` when blank
- **Multiple errors reported at once**, so the form can show every problem in one pass
- **Sort allowlisting** — a sort column outside the allowlist (including `user_id` and an injection attempt) is rejected, and sorting by priority maps to `priority_rank` so high outranks low
- **Firm pipeline** — defaults, vocabularies, real calendar dates, http(s)-only links, stable slugs, all-or-nothing import, preview that only reads, and no delete route
- **Search sanitising** — PostgREST structural characters are neutralised so a search term cannot alter query structure

Output of the original 26 contact tests: [`docs/test-output.txt`](docs/test-output.txt)

### 2. Two-account privacy test

```bash
cd backend && npm run privacy-test
```

Signs in as two users, has each create a contact, then has User A attack User B's contact by its real id. It checks:

1. Each user's list contains only their own contacts
2. Through the API, A cannot read, edit, or delete B's contact
3. **Calling the Data API directly, bypassing the Express server entirely**, A still cannot read, update, or delete B's row
4. A cannot reassign `user_id` to give a row away (the `WITH CHECK` clause)
5. B's contact is intact and unmodified after every attempt
6. Requests with no token are rejected, and anonymous callers see nothing
7. The same attacks fail against firms, intel and activities, including attaching A's rows to B's firm, and firms cannot be deleted or overwritten by import

Step 3 is the one that matters. It proves the protection is Row Level Security inside Postgres, not a filter in application code that could be bypassed.

The recorded runs below predate the firm pipeline and show the 16 contact checks. The script now makes 42.

Full output, run locally: [`docs/privacy-test-output.txt`](docs/privacy-test-output.txt)

The same 16 checks also pass against the **deployed** application — all six
groups, including the direct-to-Data-API attempts, run against
`https://backend-two-chi-31.vercel.app`:
[`docs/privacy-test-production.txt`](docs/privacy-test-production.txt)

```bash
API_BASE_URL=https://backend-two-chi-31.vercel.app \
AUTH_ORIGIN=https://frontend-nine-sage-ssp4ykzkuf.vercel.app \
npm run privacy-test
```

```
1. Listing through the API
  [PASS] A's list includes A's own contact
  [PASS] A's list does NOT include B's contact
  [PASS] B's list does NOT include A's contact

2. A targets B's contact by id, through the API
  [PASS] read is refused — status 404
  [PASS] edit is refused with 404 — status 404
  [PASS] delete is refused with 404 — status 404

3. A targets B's contact by calling the Data API DIRECTLY
   (proves the boundary is RLS in Postgres, not application code)
  [PASS] direct read returns no rows — returned []
  [PASS] direct update affects no rows — status 200
  [PASS] direct delete affects no rows — status 200

4. A tries to give their own contact away to B (RLS WITH CHECK)
  [PASS] reassigning user_id is blocked — status 403

5. B's contact is intact after every attempt
  [PASS] B's contact still exists
  [PASS] B's contact name was not modified

6. Unauthenticated access
  [PASS] API rejects a request with no token — status 401
  [PASS] Data API exposes nothing to anonymous callers — status 400

All privacy checks passed. User A cannot read or change User B's contacts.
```

### 3. Invalid input fails safely

See the [validation error screenshot](#screenshots) above.

Validation is enforced at three layers: the browser form, the Express API, and the database `CHECK` constraints. Bypassing the first two still fails at the third.

---

## Deployment

Two independent Vercel projects from the one repository, distinguished by **Root Directory**.

**Automated:** with `gh auth login` and `vercel login` done once, `./deploy.sh`
performs every step below — creates the repo, deploys both projects, and sets
the production environment variables from your local `.env` files. The manual
steps are documented here because they are what the script automates.

### Backend

1. Vercel → Add New Project → import this repository
2. Set **Root Directory** to `backend`
3. Add environment variables: `NEON_DATA_API_URL`, `NEON_AUTH_BASE_URL`, `CORS_ORIGIN` (the frontend's production URL)
4. Deploy, then note the URL

### Frontend

1. Add New Project → import the **same** repository again
2. Set **Root Directory** to `frontend` (framework preset: Vite)
3. Add environment variables: `NEXT_PUBLIC_NEON_AUTH_URL`, `NEXT_PUBLIC_NEON_DATA_API_URL`, and `VITE_API_BASE_URL` pointing at the backend URL from the previous step
4. Deploy

### Then

5. Add the frontend's production domain to **Neon Auth → trusted origins**, or sign-in will fail there
6. Set the backend's `CORS_ORIGIN` to the frontend's production domain and redeploy
7. Open the site in a private window and re-run the verification checklist

`frontend/vercel.json` rewrites all paths to `/` so client-side routing works on refresh. `backend/vercel.json` routes all paths to the Express handler in `api/index.js`.

---

## Known limitations

- **`@neondatabase/neon-js` is beta** (`0.7.0-beta`). The JWT is read from the session object, which the SDK populates from a `set-auth-jwt` response header — an internal detail not covered by its public types, so `getAccessToken()` normalises it defensively. A future release may formalise this.
- **No email verification or password reset.** Managed Better Auth supports both; neither is wired up, so a typo in an email address is unrecoverable.
- **Preview deployments will not sign in.** Vercel gives each preview a rotating URL, and only the stable production domain is registered as a Neon Auth trusted origin.
- **Search and sort are unpaginated.** Every matching contact is fetched at once. Fine for a personal network of a few hundred; it would need cursor pagination beyond that.
- **No optimistic UI.** Every mutation refetches the list, which is simple and always correct but adds a round trip.

### What I would do next

1. **Pagination and an index-backed cursor**, before the list outgrows one request.
2. **A tighter `CHECK` on `where_met`** and structured tags, so filtering by event becomes exact rather than a substring match.
3. **Email verification and password reset**, the two most obvious gaps in the account lifecycle.
4. **Integration tests against a throwaway Neon branch** in CI, so the RLS policies themselves are tested on every push rather than by a script run by hand.
5. **Follow-up reminders outside the app**, building on the next-action dates in the firm pipeline.
