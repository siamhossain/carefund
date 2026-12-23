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
- Receipt: verified money in — userId, accountId, amount, receivedAt, channel (BKASH|BANK; derived
  from the account type, not asked in the form),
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
  ONE exception (added later): admin deleting a deactivated/rejected donor erases their money history
  (see "Donor deletion" below).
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

---

## Status (updated 2026-12-23)

**All phases 0–9 are done.** Everything below was added afterwards, at the user's request,
one commit per feature, all pushed to `origin main` (github.com/siamhossain/carefund, private).

| Commit | What |
|---|---|
| 5ceeeae | Minimum password length 10 → 8 |
| a47c383 | UI redesign: "Deep Ocean" dark glass theme, fonts, admin sidebar, rebuilt dashboards |
| 5bc0d9a | Admin donor history page `/admin/users/[id]` with month filter; names link to it |
| 0af045b | "Via" field removed; receipt channel derived from fund account type |
| f4d6878 | All dates dd/mm/yyyy (`src/lib/date.ts`); custom `DateInput` replaces native date pickers |
| 7c31d85 | Admin dashboard: this month's cash-flow card (raised / expensed / net) |
| 560e11c | Donor read-only views: tabs Dashboard / Fund / Donors |
| 214ac6f | Donor Fund card shows this month's raised/spent; tab "My giving" → "Dashboard" |
| b09c81a | Admin can delete deactivated/rejected donors (erases money history) + styled confirm dialog |
| ccae95f | Admin dashboard reorganised: monthly cash flow on top (collected / still to collect / expenses / in hand), "since the start" collection + expenses, % ring; repeats removed |
| 6b23152 | Same balance cards for donors: shared `FundSummaryCards` + `fundSummary` service; in/out bar removed |
| 6aaa9ab | Donor side as a mobile app: one home (slim this-month line, tiles My payments / Donors / Fund history, fund cards); sub-screens with back button; no tabs |
| 76b9079 | Light "Clinic Calm" + dark "Soft Night" themes with switcher; "Due" → "Total donation" on payment history |

Checks at last commit: typecheck, lint (0 problems), 142 tests, build — all green.

### Design system (current)
- Two themes in `src/app/globals.css`. Light **Clinic Calm** is `:root` (bg `#F4F8F8`, card white,
  border `#DCE7E7`, text `#10302F`, muted `#536B6A`, primary teal `#0F766E`); `.dark` on `<html>` is
  **Soft Night** (bg `#0F1720`, card `#17212C`, border `#2A3746`, text `#E6EDF3`, primary `#5EC4B6`).
- Switcher `src/components/theme-toggle.tsx` (donor header, admin sidebar, auth pages); choice in
  localStorage `carefund-theme`, applied before paint by the inline script in `app/layout.tsx`;
  no saved choice → follows the device setting.
- Light theme remaps pale Tailwind shades (teal/green/rose/amber/sky/blue 200–300) to deeper ones
  so existing `text-teal-300` etc. stay readable; `.dark` restores Tailwind's values.
  Faint overlays use the theme-aware `ink` colour (`bg-ink/5`, `divide-ink/10`), never `white/…`.
- `bg-brand` = `var(--brand)` (teal gradient; white text) on hero cards, primary buttons, logo.
  `glass` is now a plain card (card bg + border + soft shadow); `gradient-text` = primary colour.
- Status colours are semantic only: paid = green, pending/partial = amber, unpaid = rose.
- Fonts: Sora (headings), Plus Jakarta Sans (body), Hind Siliguri (Bangla).
- Shared UI: `src/components/ui-kit.tsx` (PageHeader, StatTile, Panel, ProgressRing, ProgressBar,
  IconBadge tones teal/sky/blue/green), `fund-summary.tsx` (dashboard balance cards, admin + donor),
  `screen-header.tsx` (donor sub-screen title + back), `month-range-filter.tsx`,
  `action-form.tsx` (ActionForm, Field, TextInput, Select, DateInput, ReceiptFields).
- Admin nav: `src/components/admin-nav.tsx` (sidebar). Donor side has no tabs: `/donor` home links
  to every screen.

### Features added after the plan
- **Admin donor history** (`/admin/users/[id]`): profile, due/paid/outstanding/credit, months
  table, receipts with allocations; month range filter. Service `donorHistory` (reports.ts);
  `donorMonths` takes an optional period range.
- **Admin dashboard cash flow**: `rangeReport` for the current Dhaka month.
- **Donor views (read-only, no actions)**: `/donor` (own giving), `/donor/fund` (all-time and
  this-month raised/spent, balance; month filter; month-by-month bars; expense list —
  service `fundOverview`), `/donor/donors` (month picker, everyone's paid/owed status),
  `/donor/donors/[id]` (any member's history). Privacy: names and amounts only — never
  email, phone, transaction references, account names or voided rows; pending/rejected users hidden.
- **Donor deletion** (`deleteDonor` in services/users.ts): only INACTIVE or REJECTED donors
  (active → deactivate first). Erases receipts, allocations, confirmations, monthly dues,
  login, sessions; fund totals drop. Migration `20261222200000_allow_donor_erase` lets the
  void-only/append-only triggers step aside ONLY inside a transaction that sets
  `carefund.erase_donor = 'on'` (transaction-local). AuditLog rows are never deleted: the donor's
  own entries get `actorId = NULL`; a `USER_DELETED` entry records name, contact, receipt count,
  total paid, reason. Applied to both carefund_test and carefund_dev.

### Known gaps / possible next steps
- No **Reactivate** for deactivated donors — this is the user's practice exercise
  (`docs/EXERCISE.md`); don't solve unless asked.
- After a **partial** payment is verified, the donor can't confirm again that month (one
  PENDING/VERIFIED confirmation per month); admin records the rest via Receipts.
- Fund accounts of type OTHER (e.g. cash) are recorded with channel BANK (enum has only BKASH|BANK).
- Month pickers (`type="month"`) still follow the browser locale; only date pickers were replaced.
- Offered but not answered: seed safety check refusing when non-`@carefund.test` users exist.

### Working conventions (user's standing rules)
- Show the full commit message and **wait for explicit approval** before every commit/push.
- **Never** add a Claude `Co-Authored-By` trailer or any Claude attribution to commits.
- **Never** seed/reset/truncate `carefund_dev` without asking (a reseed once deleted the user's
  admin). Prisma blocks `migrate reset` from agents unless the user gives explicit consent.
  Non-destructive `prisma migrate deploy` on dev only after asking.
- The user runs their own server on port 3000 — never stop it. For screenshots, run a separate
  `next start -p 3100` against **carefund_test** (seed via a temp copy of prisma/seed.ts with the
  `_dev` guard swapped to `_test`), and stop only that process afterwards.
- Keep token use lean; reply briefly when the user says "just reply".
