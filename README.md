# CareFund

Private medical-donation tracker for a small donor group (6–15 people). Donors pledge a monthly
amount, tap **Confirm My Donation** after sending it by bKash or bank, and an admin verifies each
payment against the statement. Admins also record expenses and transfers; balances are always
calculated from the records.

Local only (no deployment). Design decisions: [PLAN.md](PLAN.md). How it was built, phase by phase:
[docs/REPORT.md](docs/REPORT.md).

## Stack

Next.js 16 (App Router, Server Actions) · TypeScript · Tailwind 4 + shadcn/ui · PostgreSQL 16 ·
Prisma 7 · Better Auth · Zod · Vitest (against a real test database).

## Setup

Requires Node 24+ and PostgreSQL 16 with a `carefund` user owning two databases,
`carefund_dev` and `carefund_test`.

```bash
cp .env.example .env    # fill in passwords; generate BETTER_AUTH_SECRET with: openssl rand -base64 32
npm install             # also runs `prisma generate`
npm run db:migrate      # apply migrations to carefund_dev (regenerates the Prisma client)
npm run admin:create    # interactive: create the first admin (the only way to get one)
npm run dev             # http://localhost:3000
```

Optional: `npm run db:seed` fills `carefund_dev` with fictional data (it wipes the database first;
seeded users have no passwords). Run `admin:create` after seeding.

## Using it

| Who | Where | What |
| --- | --- | --- |
| New donor | `/register` | Name, email, mobile, proposed monthly amount, password. Waits for approval. |
| Admin | **Users** | Approve (set the monthly amount), reject or deactivate donors. |
| Donor | `/donor` | See this month's due/paid, tap **Confirm My Donation**, view history. |
| Admin | **Confirmations** | Verify (record what actually arrived) or reject with a reason. |
| Admin | **Receipts** | Record money without a confirmation, void mistakes, apply leftover credit. |
| Admin | **Expenses**, **Accounts** | Record expenses and transfers, add fund accounts. |
| Admin | **Month**, **Reports** | Per-month status (and amount changes), date-range totals, CSV downloads. |

Each month's obligations are created automatically when the admin or a donor opens their dashboard.

### Admin tasks from the terminal

```bash
npm run admin:create          # create an admin
npm run user:reset-password   # set a new password for any user (signs them out everywhere)
```

Email is not configured, so there is no "forgot password" link: a donor asks an admin, who runs
`user:reset-password` and tells them the new password in person or by phone.

## Commands

```bash
npm run dev | build | start
npm test                       # Vitest against carefund_test (migrated automatically; refuses non-*_test DBs)
npm run lint
npm run typecheck
npm run db:migrate -- --name x # create + apply a migration in development
npm run db:seed                # reset carefund_dev to fictional data
npm run db:reset               # drop and re-apply all migrations on carefund_dev
```

## Project layout

```
prisma/schema.prisma, migrations/   schema; the init migration also holds CHECKs, partial unique
                                    indexes and immutability triggers Prisma cannot express
prisma/seed.ts                      fictional development data
scripts/                            admin:create, user:reset-password
src/app/                            pages: (public) login/register/pending/rejected, donor/, admin/
src/app/api/auth/[...all]           Better Auth handler
src/app/api/export/[report]         CSV downloads (admin only)
src/server/auth/                    Better Auth config + guards (requireAdmin, requireActiveDonor)
src/server/actions/                 Server Actions: guard → validate → service → refresh
src/server/services/                business rules and transactions
src/lib/                            money, periods (Asia/Dhaka), CSV, shared Zod validation
tests/                              integration tests against carefund_test
```

## Money rules

- Amounts are BDT with 2 decimals, carried as strings or `Decimal`s, never JS floats.
- Months are calendar months in Asia/Dhaka (UTC+6).
- Balances = receipts − expenses − transfers out + transfers in, ignoring voided rows. Never stored.
- Financial rows are never edited or deleted: they are voided (with a reason) and re-recorded.
- A payment pays a month only up to what is owed; any excess stays on the receipt as credit.
- Every change is written to an append-only audit log.

## Security notes

- Every admin/donor page and every Server Action calls a guard; `tests/guard-coverage.test.ts`
  fails if one is added without it.
- Void-only financial rows and the append-only audit log are enforced by Postgres triggers.
- CSV exports are admin-only, audited, and neutralize spreadsheet formula injection.
- Rate limiting (stored in Postgres): 5 sign-ins per minute and 5 sign-ups per hour per client IP.
- Security headers: `frame-ancestors 'none'` / `X-Frame-Options`, `nosniff`, referrer and
  permissions policies; `X-Powered-By` removed.
- Session cookie is `HttpOnly` + `SameSite=Lax`, and `Secure` automatically under `https`.
  Sign-in from other origins is rejected.
- `package.json` `overrides` pin patched `effect` and `mysql2` (transitive, CLI-only) so
  `npm audit` is clean; remove them once Prisma and Better Auth ship the fixes.
- `next.config.ts` disables `next dev` writing an `AGENTS.md` file (`agentRules`,
  `experimental.agentUpgrade`).

## Known limitations

- **Before any deployment:** the rate limiter trusts `X-Forwarded-For`. Without a reverse proxy
  that overwrites it, a client can rotate fake IPs to bypass the per-IP limit. Put the app behind
  such a proxy and set `advanced.ipAddress.trustedProxies` in `src/server/auth/auth.ts`.
- No email: no self-service password reset or notifications.
- A deactivated donor cannot be reactivated from the UI yet (see [docs/EXERCISE.md](docs/EXERCISE.md)).
- Only one live confirmation per donor per month: after a partial payment is verified, the admin
  records the rest on the **Receipts** page.
- Months are only generated for the current month; if nobody opens a dashboard during a month,
  that month is not created later.
