# CareFund

Private medical-donation tracker for a small donor group. See [PLAN.md](PLAN.md) for the agreed design.

## Setup (local, no Docker)

Requires Node 24+ and PostgreSQL 16 with a `carefund` user owning `carefund_dev` and `carefund_test`.

```bash
cp .env.example .env    # fill in passwords; generate BETTER_AUTH_SECRET with: openssl rand -base64 32
npm install             # also runs `prisma generate`
npm run db:migrate      # apply migrations to carefund_dev (then regenerates the Prisma client)
npm run db:seed         # optional: fictional data (seeded users cannot log in)
npm run admin:create    # interactive: create the first admin (the only way to get one)
npm run dev             # http://localhost:3000
```

## Checks

```bash
npm test          # Vitest against carefund_test (refuses any non-*_test database)
npm run lint
npm run typecheck
npm run build
```

## Auth notes

- Better Auth, email + password, sessions stored in Postgres (7 days).
- New registrations start as `PENDING_APPROVAL`; deactivated users cannot sign in and their sessions are revoked.
- Rate limiting (stored in Postgres): 5 sign-in attempts per minute and 5 sign-ups per hour per client IP.
- Email is not configured, so there is no self-service password reset: an admin resets passwords.

**Known limitation (matters only if deployed):** the client IP comes from `X-Forwarded-For`.
Without a reverse proxy that overwrites that header, a client can send a different fake IP on every
request and bypass the per-IP limit. Before exposing the app, put it behind a proxy that sets the
header and configure `advanced.ipAddress.trustedProxies` in `src/server/auth/auth.ts`.

## Security notes

- Every admin/donor page and every Server Action calls a guard (`requireAdmin` / `requireActiveDonor`);
  `tests/guard-coverage.test.ts` fails the build if one is added without it.
- Financial rows are void-only and the audit log is append-only, enforced by Postgres triggers.
- CSV exports are admin-only, audited, and neutralize spreadsheet formula injection.
- Security headers: clickjacking protection (`frame-ancestors 'none'`, `X-Frame-Options`), `nosniff`,
  strict referrer and permissions policies; `X-Powered-By` removed.
- Session cookie is `HttpOnly` + `SameSite=Lax`; it becomes `Secure` automatically when
  `BETTER_AUTH_URL` uses `https`. Sign-in from other origins is rejected.
- `package.json` `overrides` pin patched `effect` and `mysql2` (transitive, dev/CLI-only) so
  `npm audit` is clean; remove them once Prisma and Better Auth ship the fixes.
