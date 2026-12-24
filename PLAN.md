# CareFund — Agreed Implementation Plan

Private medical-donation tracker for a small donor group (6–15 people).
Learning reviews are postponed: build first, study later via one git commit per phase.

## Decisions already made
- Location: /home/siam/projects/carefund (ext4; NOT the NTFS drive).
- Stack: Next.js App Router + TypeScript, Tailwind + shadcn/ui, PostgreSQL 16 (local, no Docker),
  Prisma, **Better Auth** (email/password, DB sessions, built-in rate limiting), Zod, Vitest
  against a real test database. No E2E for now. Not deployed yet (planned: Vercel free
  `*.vercel.app` domain + Neon Postgres).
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
  timestamps. Partial UNIQUE(userId, period) WHERE status = 'PENDING' (custom SQL; was
  `<> 'REJECTED'` until 14352ed, so a donor can now confirm the rest after a part payment).
- FundAccount: name, type (BANK|BKASH|CASH|OTHER), active. Accounts only show where money came
  in (sum of live receipts); they are not spendable balances.
- Receipt: verified money in — userId, accountId, amount, receivedAt, channel (BKASH|BANK|CASH;
  derived from the account type, not asked in the form; OTHER → BANK),
  reference, optional confirmationId; void fields. CHECK amount > 0.
- ReceiptAllocation: receiptId, contributionId, amount. UNIQUE(receiptId, contributionId);
  sum(allocations) ≤ receipt amount; allocation ≤ month outstanding.
- Expense: amount, date, description, category (fixed list), reference; accountId is nullable
  legacy (expenses come from the fund as a whole). Void fields remain but new expenses are
  deleted, not voided.
- Transfer: fromAccountId, toAccountId (CHECK differ), amount, date; void fields. Table kept,
  but transfers were removed from the UI and services (617cbc2).
- AuditLog: actorId, action, entityType, entityId, before/after JSON, reason, createdAt. Append-only.

## Fixed business rules
- Money: Decimal(12,2) BDT; all math through src/lib/money.ts (never JS floats).
- Contribution month = current month in Asia/Dhaka (UTC+6, no DST), computed server-side.
- Balances are derived, never stored. Fund "in hand" = live receipts − expenses. Per-account
  figures are collections only (money received into bKash / Bank / Cash), never reduced by
  expenses (617cbc2).
- Corrections: financial rows are never edited. Receipts: void (reason, actor, time, audit) and
  re-record; a voided receipt may then be deleted (653a3a3). Expenses: deleted, not voided
  (3a258da; DB trigger blocks UPDATE). Fund accounts: deletable only if never used. Every delete
  writes an audit entry with a snapshot. Also: deleting a deactivated/rejected donor erases their
  money history (see "Donor deletion" below).
- Month payment status is computed: UNPAID | PARTIAL | PAID | OVERPAID-prevented.
  Overpayment: allocation capped at outstanding; excess stays as receipt's unallocated credit.
- Monthly generation: admin button / auto on admin dashboard; createMany skipDuplicates → idempotent.
  Only ACTIVE donors.
- New donors: obligations start from approval month; never backfilled.
- Default amount change: applies to not-yet-generated months; per-month override with reason.
- Rejected confirmation: donor may resubmit; old rejected rows remain as history.
- Verifying a confirmation = create Receipt + allocation in one transaction. A confirmation alone
  never changes balances. A verification made by mistake can be undone (8b65b92): its receipt is
  voided, the confirmation becomes REJECTED with the reason shown to the donor.
- One WAITING confirmation per donor per month; after a part payment is verified the donor may
  confirm again for the rest (14352ed). Confirming is refused once the month is fully paid.
- While a donor has a waiting confirmation for a month, the admin cannot add a payment or apply
  credit to that month from Receipts (479c862): verify or reject the confirmation first.
- First admin: `npm run admin:create` interactive script. No public admin path.
- New donors must confirm their email (link valid 24 h) before they can sign in, and the admin
  can approve only confirmed donors (f1f2400). Users who existed before were marked confirmed.
  Password reset by email is not built: the admin resets passwords.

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

## Status (updated 2026-12-24)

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
| ec01641 | Toolbar and form controls line up (all buttons 36px like inputs) |
| def0425 | Admin menu: compact items, flat active and hover states |
| 617cbc2 | bKash/bank accounts track collections only; expenses need no account; transfers removed from UI; more expense categories (Dialysis, Shopping, Others…) |
| 3a258da | Wrong expenses are deleted (audited), not voided; expense list paginated (15/page) |
| 8b65b92 | Undo a mistaken verification; simpler wording ("Add a payment", "Due" instead of "owed"); receipts filtered by month, 15/page |
| 199e78e | Confirmation cards: details in a header, coloured names, status badges |
| 2468351 | Cash as a third way to receive money (CASH account type + channel, ready-made "Cash" account); dashboard "Collected by account" card |
| 6b36886 | Delete a fund account that was never used (audited) |
| 4b01289 | Donors page: names and badges coloured by status (waiting / active / rejected / deactivated) |
| 549e220 | Donor home: donation card with progress bar and a prominent, explained Confirm button |
| 3b55b4b | Admin dashboard: newest confirmation requests first |
| 91c423e | My payments: tiles for this month / paid / due (per month) / year total; due chip per month; month pickers prefilled |
| c9e674f | Month pickers follow the month on screen after arrows/presets; labelled Previous/Next month buttons |
| 8e9a41f | Favicon, SVG icon and Apple home-screen icon match the logo |
| 5fe29f5 | Donor header: name with initials avatar |
| 05aa0fa | Header logo links to the admin dashboard / donor home |
| 479c862 | Block adding a payment (or applying credit) while the donor has a confirmation waiting for that month |
| b6b269b | Confirmations page: newest requests first |
| 653a3a3 | Delete a voided receipt (audited); shorter Receipts messages; amount placeholder |
| 14352ed | Donors can confirm the rest after a part payment was verified (one waiting confirmation per month) |
| f1f2400 | Email verification with Brevo: confirm email before sign-in; approve only confirmed donors |

Checks at last commit: typecheck, lint (0 problems), 152 tests, build — all green.
All migrations are applied to both carefund_test and carefund_dev.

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
- `confirm-delete.tsx`: shared Delete button + confirmation dialog (expenses, accounts, voided
  receipts). `StatTile` has a `detail` variant (smaller number, bolder multi-line hint) and
  `valueClass` for coloured figures. `ActionButton` accepts `icon` and `className`.
- Logo: `src/components/brand.tsx` (links home when given `href`, no hover effect); icons in
  `src/app/icon.svg`, `favicon.ico`, `apple-icon.png`.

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

- **Donor home** (`/donor`): this month's donation card (amount due/paid, progress, status) with
  a Confirm button explaining what it does; after a part payment it becomes "Confirm the rest".
- **Receipts page**: add a payment (blocked while a confirmation waits for that month), month
  filter + pagination, Void / Undo verification, Apply credit, Delete for voided receipts.
- **Confirmations page**: waiting requests newest first, as cards; "Recently verified" list with
  Undo verification.
- **Email verification** (f1f2400): `src/server/email.ts` `sendEmail` posts to Brevo's
  transactional API (`BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`); without a key it prints
  to the console; in tests it fills `outbox`. Better Auth: `requireEmailVerification`,
  `sendOnSignUp`, `sendOnSignIn` (resend after a correct password), 24 h links, resend limited
  to 3 per 10 min. `/email-verified` page shows success or expired/broken link with a resend
  form. Admin Donors page shows "Email confirmed / not confirmed"; `approveUser` refuses
  unconfirmed donors. Migration `20261224030000_existing_users_email_verified` (applied to dev).
- **Overpayment credit**: kept on the receipt; applied manually via Receipts → Apply credit, to the
  current or an earlier month only.

### Known gaps / possible next steps
- No **Reactivate** for deactivated donors — this is the user's practice exercise
  (`docs/EXERCISE.md`); don't solve unless asked.
- Credit is not used automatically, can't go to a future month (months exist only once they
  start), and has no button on the donor page. Auto-apply on month generation + an Apply credit
  button on `/admin/users/[id]` were proposed and **deferred by the user** (2026-12-24).
- Forms clear what was typed when the server returns an error.
- Report page cards (Money in / out / Net) have no on-screen explanation; offered a hint line.
- Fund accounts of type OTHER are recorded with channel BANK.
- Month pickers (`type="month"`) still follow the browser locale; only date pickers were replaced.
- Offered but not answered: seed safety check refusing when non-`@carefund.test` users exist.

### Planned next (decided, not built)
- **Deploy**: Vercel on the free `*.vercel.app` domain + Neon Postgres. Build and test features
  locally first; deploy sets `BETTER_AUTH_URL`, `DATABASE_URL`, email keys in Vercel.
- Email via Brevo and email verification are **done** (f1f2400). Sender is a dedicated CareFund
  Gmail address verified in Brevo. Switching to Resend later only touches `deliver()` in
  `src/server/email.ts`.
- **Month-start reminders**: Vercel Cron on the 1st at 03:00 UTC (9:00 Dhaka) calling a route
  protected by `CRON_SECRET`; generate the month, email each active donor, record sends so
  nobody gets duplicates; per-donor opt-out; admin "send now" button. Optional mid-month reminder.
- Expect some spam-folder risk without a custom domain: test delivery early.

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
