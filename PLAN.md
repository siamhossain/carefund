# CareFund — Agreed Implementation Plan

Private medical-donation tracker for a small donor group (6–15 people).
Learning reviews are postponed: build first, study later via one git commit per phase.

## Decisions already made
- Location: /home/siam/projects/carefund (ext4; NOT the NTFS drive).
- Stack: Next.js App Router + TypeScript, Tailwind + shadcn/ui, PostgreSQL 16 (local, no Docker),
  Prisma, **Better Auth** (email/password, DB sessions, built-in rate limiting), Zod, Vitest
  against a real test database. No E2E for now. No deployment.
- Databases (created by user via sudo): user `carefund` / pw `carefund_dev_pw`,
  DBs `carefund_dev` and `carefund_test`.
- Mutations via Server Actions; Route Handlers only for Better Auth and CSV export.

## Architecture
UI page → Server Action → guard (requireAdmin / requireActiveDonor) → Zod validation
→ service (business rules, DB transaction) → Postgres constraints (final safety net).

```
src/app/(public) login, register, pending, rejected
src/app/donor/   src/app/admin/   src/app/api/auth/[...all]   src/app/api/export/[report]
src/server/auth/guards.ts   src/server/services/*   src/server/actions/*   src/server/db.ts
src/lib/money.ts  period.ts (Asia/Dhaka)  csv.ts  validation/*
prisma/schema.prisma, migrations/, seed.ts     scripts/create-admin.ts     tests/
```

## Data model
- User (+ Better Auth Session/Account/Verification): role (ADMIN|DONOR, default DONOR),
  status (PENDING_APPROVAL|ACTIVE|REJECTED|INACTIVE), phone, proposedAmount, defaultAmount.
- MonthlyContribution: userId, period (first day of month, DATE), expectedAmount (snapshot),
  override reason. UNIQUE(userId, period).
- DonationConfirmation: userId, period, status (PENDING|VERIFIED|REJECTED), rejectReason,
  timestamps. Partial UNIQUE(userId, period) WHERE status <> 'REJECTED' (custom SQL migration).
- FundAccount: name, type (BANK|BKASH|OTHER), active.
- Receipt: verified money in — userId, accountId, amount, receivedAt, channel (BKASH|BANK),
  reference, optional confirmationId; void fields. CHECK amount > 0.
- ReceiptAllocation: receiptId, contributionId, amount. UNIQUE(receiptId, contributionId);
  sum(allocations) ≤ receipt amount; allocation ≤ month outstanding.
- Expense: accountId, amount, date, description, category, reference; void fields.
- Transfer: fromAccountId, toAccountId (CHECK differ), amount, date; void fields.
- AuditLog: actorId, action, entityType, entityId, before/after JSON, reason, createdAt. Append-only.

## Fixed business rules
- Money: Decimal(12,2) BDT; all math through src/lib/money.ts (never JS floats).
- Contribution month = current month in Asia/Dhaka (UTC+6, no DST), computed server-side.
- Balances are derived, never stored: receipts − expenses − transfersOut + transfersIn (non-voided).
  Total = sum of accounts → transfers net to zero.
- Corrections: never edit/delete financial rows; void (reason, actor, time, audit) and re-record.
- Month payment status is computed: UNPAID | PARTIAL | PAID | OVERPAID-prevented.
  Overpayment: allocation capped at outstanding; excess stays as receipt's unallocated credit.
- Monthly generation: admin button / auto on admin dashboard; createMany skipDuplicates → idempotent.
  Only ACTIVE donors.
- New donors: obligations start from approval month; never backfilled.
- Default amount change: applies to not-yet-generated months; per-month override with reason.
- Rejected confirmation: donor may resubmit; old rejected rows remain as history.
- Verifying a confirmation = create Receipt + allocation in one transaction. A confirmation alone
  never changes balances.
- First admin: `npm run admin:create` interactive script. No public admin path.
- Email not configured: admin resets passwords; documented limitation.

## Phases (one git commit each)
0. Setup: git init, Next.js+TS+Tailwind+shadcn, Prisma, .env.example, ESLint, Vitest (~1h)
1. Schema + migrations (partial unique index, CHECKs), fictional seed (~1.5h)
2. Better Auth, login/logout, guards, admin:create script, rate limiting (~2h)
3. Self-registration + admin approve/reject/deactivate + audit (~2h)
4. Monthly generation + one-tap "Confirm My Donation" + donor dashboard (~2.5h)
5. Receipts, verify/reject, partial payments, allocation, voiding (~3h)
6. Fund accounts, expenses, transfers, derived balances (~1.5h)
7. Admin dashboard, month view, date-range report, CSV (formula-injection safe) (~2.5h)
8. Tests + lint + typecheck + build + security pass (~2h)
9. README, final report, one practice exercise (~1h)

MVP = phases 0–6 + admin dashboard + one month report with CSV.
Cut first if short on time: donor amount-change requests, advanced filters, extra reports, polish.
