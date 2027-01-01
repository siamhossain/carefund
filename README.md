# CareFund

A private medical-donation tracker for a small donor group. Donors pledge a monthly amount, send
it by bKash, bank or cash, and tap **Confirm** in the app. An admin checks each payment against the
statement and verifies it. Expenses are recorded too, and every balance is calculated from the records.

Live on **Vercel** with a **Neon** Postgres database; email through **Brevo**. Installable on phones
as an app.

## Stack

Next.js 16 (App Router, Server Actions) · TypeScript · Tailwind 4 + shadcn/ui · PostgreSQL 16 / Neon ·
Prisma 7 · Better Auth · Zod · Brevo (email) · Web Push · Vitest (against a real test database).

---

## Features

### Registration and sign-in
- **Self-registration** (`/register`): name, email, mobile number (Bangladesh format, normalized),
  proposed monthly amount, password (at least 8 characters). An optional "My amount may change each
  month" box asks for **Amount varies**; it has no effect until the admin approves it.
- **Sign in with email or mobile number**: the sign-in field takes either (`+880 1712-345678`,
  `8801712345678` and `01712345678` all work). A mobile number can be registered to one account only.
- **Email verification**: a "Confirm my email" link (valid 24 hours) is emailed on sign-up. Sign-in
  is blocked until it's clicked, and a fresh link is sent automatically when an unverified user
  tries to sign in. The `/email-verified` page confirms success or offers a new link when one has
  expired. Resends are rate-limited.
- **Admin approval**: new donors wait on a "pending" page until an admin approves them. Rejected
  donors see a "not approved" page.
- **Forgot password**: "Forgot password?" on the sign-in page emails a single-use link valid for
  **1 hour**. Setting a new password signs the user out on every device, sends a "Your password was
  changed" security email, and is recorded in the audit log. The reply never reveals whether an
  email is registered. An admin can still reset a password from the terminal.
- **Rate limiting**, stored in Postgres: sign-ins, sign-ups, verification emails and password-reset
  requests per client.
- Admin accounts can only be created from the terminal (`npm run admin:create`).

### Donor app
- **Home**:
  - this month's donation card (amount due, paid, progress, status);
  - **Confirm my donation**, and after a part payment, **Confirm the rest**;
  - **Sent by mistake? Cancel it**: while a confirmation is still waiting, the donor can cancel it
    (asks first, audit-logged). Once the admin has checked it, it can't be cancelled;
  - shortcuts to My payments, Donors and Fund history;
  - fund balances.
- **My payments**: every month (due, paid, status) and every receipt.
- **Donors**: who has paid in a chosen month. Names and amounts only.
- **Fund history**: raised and spent all-time and month by month, with bars, plus the expense list.
- **Privacy**: donors never see other members' email, phone, transaction references, fund account
  names or voided rows. Pending and rejected users are hidden.

### Admin
- **Dashboard**:
  - this month's cash flow (collected, still to collect, expenses, in hand);
  - all-time totals and % collected;
  - collections by account type;
  - a "Needs your attention" list (waiting confirmations and new registrations);
  - recent activity;
  - buttons: **Send reminders now** and **Refresh this month's dues**.
- **Month view**: each donor's due, paid and status for any month. The expected amount can be
  changed with a reason. CSV export.
- **Confirmations**:
  - waiting requests, newest first;
  - **Verify**: choose the account and amount received, date and reference. This records the
    receipt and pays the month;
  - **Reject** with a reason, which the donor sees;
  - a "Recently verified" list with **Undo verification**.
- **Receipts**:
  - **Add a payment** a donor didn't confirm (cash, the rest of a part payment). It's blocked while
    a confirmation for that month is waiting;
  - month filter and pagination;
  - **Change account** when a payment was recorded into the wrong one (the month stays paid, no email);
  - **Void** with a reason, then **Delete** voided receipts;
  - **Apply credit** from an overpayment to the current or an earlier month.
- **Expenses**: record (category, description, amount, date, reference) and delete. Deletions are
  audited.
- **Accounts**: bKash, bank and cash fund accounts. Add, edit (name and type), deactivate or delete, and see what was
  collected in each.
- **Reports**: money in, money out and net for any date range, by donor and by category, with
  CSV exports.
- **Donors**:
  - pending registrations with an "Email confirmed / not confirmed" badge. Approval is only
    possible once the email is confirmed, and sets the monthly amount;
  - **Amount varies** (tick at approval, already ticked if the donor asked for it, or a switch on
    the donor's page): for donors with no fixed amount, e.g. sending from abroad. Any payment
    settles the month and nothing is counted as due; reminders carry no amount and stop after any
    payment;
  - **View as donor** (button beside each active donor): see the donor side exactly as they do, view
    only, until you tap Exit;
  - reject, deactivate, or delete (inactive or rejected donors only);
  - a full history page per donor with a month-range filter.
- **Mobile**: a hamburger menu with a slide-in drawer.

### Money rules
- Amounts are BDT with 2 decimals, never floating point. Months follow Asia/Dhaka time.
- Each month's dues are created automatically (when a dashboard opens, and by the daily reminder job).
  The amount is copied from the donor's monthly amount at that moment.
- A payment pays a month only up to what is owed. Anything extra stays on the receipt as credit.
- **Official start month: January 2027** (`src/lib/start-month.ts`). Donors can register, be approved and
  look around earlier, but nothing dated before it counts: no dues, reminders, payments or expenses.
  `FUND_START_MONTH` overrides it, e.g. on a development site.
- One waiting confirmation per donor per month.
- Balances are always calculated, never stored. Receipts are voided rather than edited.
- Every change is written to an append-only **audit log**.

### Emails and phone notifications
- **Payment receipt**: when an admin verifies or adds a payment, the donor gets a digital receipt
  email showing the receipt number, amount, date, method, reference, which month it paid, and what
  is still due or kept as credit. They also get a phone notification.
- **Monthly reminders** go only to donors who haven't paid yet. Anyone who has paid, or who has
  confirmed and is waiting for verification, is skipped:

  | Day of month (Dhaka, ~9:00) | Phone notification | Email |
  |---|---|---|
  | 1st | ✅ "December 2026 donation is due" | ✅ |
  | 5th, 8th | ✅ "Reminder: … still due" | — |
  | 10th | ✅ "Last reminder" | ✅ |

  A part payer sees only the amount left. Each reminder is logged, so nobody gets the same one twice.
  The admin's **Send reminders now** button works any day, once per day.
- **Admin phone notifications** (no email): each admin taps **Turn on** on the dashboard, then hears when
  a new donor has confirmed their email and is ready to approve, and when a donor confirms a payment.
- **"You're approved" email** to the donor when an admin approves them.
- **Phone notifications** (Web Push): donors tap **Turn on** on their home page. Tapping a
  notification opens the right page. Phones that unsubscribe are removed automatically.

### App and design
- **Installable app (PWA)**: an "Install CareFund" card on the donor home for Android, and
  "Add to Home Screen" instructions for iPhone. It opens full screen with its own icon.
- **Light and dark themes** ("Clinic Calm" and "Soft Night"). The theme follows the device setting
  and can be switched with a toggle.
- Responsive layouts for phone and desktop. Dates are shown as dd/mm/yyyy.

### Security
- Every admin and donor page, and every Server Action, calls a guard. `tests/guard-coverage.test.ts`
  fails if one is missing.
- Void-only receipts and transfers, plus the append-only audit log and allocations, are enforced
  by Postgres triggers.
- CSV exports are admin-only, audited, and protected against spreadsheet formula injection.
- Security headers: `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, referrer and
  permissions policies. The session cookie is `HttpOnly` + `SameSite=Lax` (+ `Secure` on https).
- The cron endpoint requires `CRON_SECRET`. Email content escapes user-entered text.

---

## Setup (local)

Requires Node 24+ and PostgreSQL 16 with two databases, `carefund_dev` and `carefund_test`.

```bash
cp .env.example .env          # fill in values (see comments in the file)
npm install                   # also runs `prisma generate`
npx prisma migrate deploy     # create the tables in carefund_dev
npm run admin:create          # your admin login
npm run dev                   # http://localhost:3000
```

Without `BREVO_API_KEY`, emails are printed to the terminal instead of sent. Without VAPID keys,
phone notifications are printed instead of sent. `npm run db:seed` fills carefund_dev with
fictional data (it wipes the database first).

### Environment variables

| Variable | Needed for |
|---|---|
| `DATABASE_URL` | The app's database (Neon: the **pooled** string) |
| `TEST_DATABASE_URL` | `npm test` (must end in `_test`; local only) |
| `BETTER_AUTH_SECRET` | Signing sessions (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | The site's address, e.g. `https://carefund-zeta.vercel.app` |
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | Sending email (sender verified in Brevo) |
| `FUND_START_MONTH` | Optional: overrides the official start month (`2027-01`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone notifications (`npx web-push generate-vapid-keys`) |
| `CRON_SECRET` | Protects the daily reminder job (Vercel only) |

## Deployment (Vercel + Neon)

1. Neon project (region Singapore). Apply migrations and create the admin with the **direct**
   string: `DATABASE_URL="<direct string>" npx prisma migrate deploy`, then `npm run admin:create`.
2. Import the GitHub repo in Vercel, set the environment variables above, and set the function
   region to `sin1`.
3. `vercel.json` schedules the reminder job daily at 03:00 UTC (9:00 Dhaka).
4. Every push to `main` deploys automatically. **When a commit adds a migration, run
   `prisma migrate deploy` on Neon.**

## Commands

```bash
npm run dev | build | start
npm test                       # Vitest against carefund_test (migrated automatically)
npm run lint
npm run typecheck
npm run admin:create           # create an admin
npm run user:reset-password    # set a new password for a user (signs them out everywhere)
npm run db:seed                # WIPES carefund_dev and fills it with fictional data
```

## Known limitations

- A deactivated donor can't be reactivated from the app yet ([docs/EXERCISE.md](docs/EXERCISE.md)).
- Credit isn't applied automatically and can't be put toward a future month.
- Months are created for the current month only. A month in which no dashboard was opened and no
  reminder ran isn't created later.
- Without a custom email domain, some emails may land in spam at first.
