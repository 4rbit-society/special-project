# Testing report fixes

## Purpose and source

This change set addresses the agreed security findings from the supplied `Mic Test Mic Test.pdf` report against the system status that was reviewed on the `fix/testing-report` branch. The report was read alongside the application code, database schema, and current deployment setup. This README records the findings selected for this implementation, the resulting changes, and the checks available for review.

The report file is a source document from the workspace and is not included in this branch. The implementation here is based on its findings and the agreed scope: prioritize the high-severity logout issue and add a separate six-digit Staff PIN to protect the return from Child view.

## Finding-to-fix traceability

| Report finding | Risk observed | Change implemented | Review evidence |
| --- | --- | --- | --- |
| D-1, High: logout did not invalidate an already issued JWT | A copied or retained token could continue to access protected API routes after logout, until its expiry. | Login now sets a signed JWT in an HttpOnly cookie and creates an `auth_sessions` row. Protected routes require both a valid JWT and a live, unrevoked session. Logout revokes that session and clears the cookie. The browser no longer stores or returns the token in JavaScript. | `apps/api/src/routes/auth.ts`, `apps/api/src/auth/cookies.ts`, `apps/api/src/auth/sessionRepository.ts`, `apps/api/src/middleware/requireAuth.ts`, `apps/web/src/lib/client.ts`, `apps/web/src/lib/session.ts` |
| D-4, Low: Child view could be left without staff verification | A child could navigate back to staff controls without an adult check. | Staff configure a separate six-digit PIN in Settings. The PIN is hashed with bcrypt and is required when leaving Child view. Five failed attempts lock the session for five minutes. | `apps/api/src/routes/auth.ts`, `apps/api/src/auth/schemas.ts`, `apps/web/src/StaffPages.tsx`, `apps/web/src/ChildView.tsx`, `apps/web/src/App.tsx` |

The PIN is a short staff check for returning to the workspace. It is not the account password and does not prompt when entering Child view. A PIN must be configured before staff can open Child view.

## Implementation details

- Added `auth_sessions` storage and the `staff_pin_hash` user field. The schema runner applies the base schema and records legacy upgrades in the versioned `schema_migrations` table.
- Protected API routes validate session state in addition to the signed token. Session expiry, revocation, and PIN lockout are checked server-side.
- Login uses an HttpOnly cookie whose name, path, and SameSite policy come from API configuration; production cookies are Secure. The API validates request origins for write operations and supports configured frontend origins.
- The web client sends cookies with API requests and stores only a non-secret active-session marker in browser storage. Logout waits for the server-side revocation before clearing local app state.
- Settings requires the current account password when setting or changing the PIN. PIN verification failures are rate limited per authenticated session.
- Updated API and browser-flow fixtures, deployment proxy settings, environment examples, and the SRS/backend documentation to match the new behavior.

## Earlier branch verification

These checks were completed before the review-feedback follow-up:

- `npm run typecheck` — passed for API, web, and shared workspaces.
- `git diff --check` — passed with no whitespace errors.
- `npm run db:schema` — applied eight schema statements against the configured local database and migrated it for the PIN and session features.
- Manual local run — after the schema migration, the user reported that the application was working and account creation/login succeeded.
- Pull request CI — passed before this follow-up: API unit tests, frontend API-client tests, MySQL route integration tests, MySQL-backed database tests, connected browser tests (16 passed), MariaDB route integration tests, and MariaDB-backed database tests.

The full database suite was not run locally because this workspace has no dedicated `*_test` database configured. During the earlier CI review, the schema table expectation and PIN/account-switch browser assertions were corrected.

## Review feedback follow-up verification

- `npm run typecheck -w @starter/api` — passed.
- `npx tsc -p apps/api/tsconfig.docker.json --noEmit` — passed, including deployable scripts.
- `npm test -w @starter/api` — passed (183 tests, 2 todo).
- The database migration suite was not run in this session; it requires a dedicated `*_test` database.

## Scope and follow-up

This branch is based on `main` and intentionally excludes the separate `feature/multilingual-talk-english-filipino` implementation. Other findings in the report, including medium- and low-severity usability, presentation, and health-response items, were not included in this agreed security-focused implementation and should be tracked for later triage.

Before deployment, apply the database migration with `npm run db:schema` and configure a strong `JWT_SECRET`. For a frontend hosted on a separate origin, set `FRONTEND_ORIGIN` to its exact browser-visible origin.
