# CareFund: final report

Built 22 December 2026 in ten phases, one commit each, so the history can be studied step by step.
About 4,900 lines of TypeScript and SQL (excluding generated code) and 124 tests, all running
against a real Postgres test database.

**How to study it:** check out one phase at a time (`git show <commit> --stat`, then read the
files it lists), run `npm test`, and read the tests next to the code they cover. Tests explain
the rules more precisely than prose.

## Phase by phase

| Phase | Commit | What to look at | Concepts |
| --- | --- | --- | --- |
| 0 Setup | `90ba2dc` | `vitest.config.mts`, `tests/setup.ts`, `src/server/db.ts` | Test DB guard (refuses non-`_test` DBs), Prisma client singleton, `server-only` |
| 1 Schema | `cf12aa7` | `prisma/schema.prisma`, `prisma/migrations/*_init/migration.sql`, `tests/db-constraints.test.ts` | CHECK constraints, partial unique index, triggers that make rows void-only / append-only |
| 2 Auth | `a4ff5fa` | `src/server/auth/auth.ts`, `guards.ts`, `scripts/create-admin*.ts` | Database sessions, rate limiting, guards in every page and action, `input: false` fields |
| 3 Registration | `6277d1c` | `src/server/services/users.ts`, `src/lib/validation/users.ts` | Server-side validation in a sign-up hook, state machine via conditional `updateMany`, audit log |
| 4 Monthly | `fc37c96` | `src/server/services/contributions.ts`, `src/app/donor/page.tsx` | Idempotent generation (`createMany` + `skipDuplicates`), Asia/Dhaka month boundaries, computed status |
| 5 Receipts | `8d169f2` | `src/server/services/receipts.ts`, `tests/receipts.test.ts` | One transaction per business action, `SELECT … FOR UPDATE` row locks, allocation capping, voiding |
| 6 Ledger | `dc79e2c` | `src/server/services/ledger.ts` | Derived balances in one SQL query, consistent lock order (no deadlocks), overdraft prevention |
| 7 Reports | `558bcde` | `src/server/services/reports.ts`, `src/lib/csv.ts`, `src/app/api/export/[report]/route.ts` | Date-range boundaries, CSV formula injection, route-handler auth (403 instead of redirect) |
| 8 Security | `abd3840` | `tests/guard-coverage.test.ts`, `next.config.ts` | Static test that every action is guarded, security headers, npm `overrides` |
| 9 Docs | (this one) | `README.md`, `scripts/reset-password*.ts`, this file | Admin password reset, documenting limitations honestly |

## The request path (read this once, then every feature makes sense)

```
page (server component)            → calls a guard, reads through services
  form → Server Action             → src/server/actions/*  ("use server")
           guard                   → requireAdmin / requireActiveDonor (redirects if not allowed)
           Zod validation          → src/lib/validation/*  (same schemas the browser uses)
           service + transaction   → src/server/services/* (business rules, row locks, audit)
           Postgres constraints    → final safety net (CHECKs, unique indexes, triggers)
```

Each layer catches what the one before might miss. The database rules are tested directly
(`tests/db-constraints.test.ts`), so they still hold even if a service has a bug.

## Bugs the tests caught while building

Worth re-reading: each is a mistake that is easy to make in real projects.

1. **A NULL in a CHECK constraint passes it** (Phase 1). `length(btrim(reason)) > 0` is NULL, not
   false, when `reason` is NULL, and Postgres accepts NULL. Fixed with explicit `IS NOT NULL`.
2. **Better Auth could not copy users with money values** (Phase 3). It uses `structuredClone`, and
   Prisma `Decimal` objects cannot be cloned, so sign-in would have failed for every approved donor.
   Fixed by giving Better Auth a client view that returns those columns as strings (`auth.ts`).
3. **A synchronous throw from a function that should reject** (Phase 6). `recordTransfer` threw
   before returning a promise; making it `async` fixed it.
4. **A waived month (amount 0) showed as unpaid** (Phase 7). The status check tested "nothing paid"
   before "nothing owed".
5. **`next build` failed where `next dev` worked** (Phase 2). With Cache Components, pages that read
   the session need `export const instant = false`. Always run the production build, not just dev.

## Decisions and trade-offs

- **Allocation goes to the confirmed month only**, capped at what is owed; the excess stays as
  credit that an admin applies elsewhere. Simple and predictable, rather than automatically
  paying the oldest month first.
- **Spending more than an account holds is refused**, but voids are never blocked: a correction
  may legitimately reveal that a balance was wrong.
- **Rate limiting is stored in Postgres**, so it survives restarts, and sign-in goes through the
  browser client because Better Auth only rate-limits HTTP requests, not server-side calls.
- **No strict script Content-Security-Policy:** Next's inline scripts would need per-request
  nonces. Revisit before deploying.
- **Generation runs when dashboards open**, not on a schedule, because there is no deployment.

## Known limitations

See the README's "Known limitations". The one that matters before any deployment is the rate
limiter trusting `X-Forwarded-For` without a reverse proxy.

## Next steps, if the project continues

1. The practice exercise: [EXERCISE.md](EXERCISE.md) (reactivate a donor).
2. Deployment checklist: reverse proxy + `trustedProxies`, `https` URL, nonce-based CSP, backups.
3. Optional email (password reset, "your donation was verified" notices).
4. A scheduled job so months are created even if no one opens the app.
