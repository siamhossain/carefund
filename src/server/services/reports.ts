import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { addMonths, currentPeriod, formatPeriod } from "@/lib/period";
import { beforeStart, notBeforeStart, startInstant, startPeriod } from "@/lib/start-month";

import { donorMonths, type PaymentStatus, paymentStatus } from "./contributions";
import { ServiceError } from "./errors";

type Db = Pick<PrismaClient, "$transaction" | "monthlyContribution" | "donationConfirmation" | "receipt" | "expense">;
const ZERO = () => new Prisma.Decimal(0);
const sum = (xs: { amount: Prisma.Decimal }[]) => xs.reduce((s, x) => s.plus(x.amount), ZERO());

// ─── Month view ──────────────────────────────────────────────────────────────

export type MonthRow = {
  contributionId: string; userId: string; donor: string; email: string; phone: string | null; donorStatus: string;
  expected: Prisma.Decimal; paid: Prisma.Decimal; outstanding: Prisma.Decimal; status: PaymentStatus;
  amountVaries: boolean; overrideReason: string | null; confirmation: string | null;
};

export async function monthReport(db: Db, period: Date) {
  const [rows, confirmations] = beforeStart(period) ? [[], []] : await Promise.all([
    db.monthlyContribution.findMany({
      where: { period },
      orderBy: { user: { name: "asc" } },
      select: {
        id: true, expectedAmount: true, amountVaries: true, overrideReason: true, userId: true,
        user: { select: { name: true, email: true, phone: true, status: true } },
        allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } },
      },
    }),
    db.donationConfirmation.findMany({ where: { period }, orderBy: { submittedAt: "asc" }, select: { userId: true, status: true } }),
  ]);
  const latest = new Map(confirmations.map((c) => [c.userId, c.status]));
  const months: MonthRow[] = rows.map((r) => {
    const paid = sum(r.allocations);
    return {
      contributionId: r.id, userId: r.userId, donor: r.user.name, email: r.user.email, phone: r.user.phone, donorStatus: r.user.status,
      expected: r.expectedAmount, paid, outstanding: Prisma.Decimal.max(r.expectedAmount.minus(paid), 0),
      status: paymentStatus(r.expectedAmount, paid, r.amountVaries), amountVaries: r.amountVaries, overrideReason: r.overrideReason, confirmation: latest.get(r.userId) ?? null,
    };
  });
  const total = (k: "expected" | "paid" | "outstanding") => months.reduce((s, m) => s.plus(m[k]), ZERO());
  const count = (s: PaymentStatus) => months.filter((m) => m.status === s).length;
  return {
    rows: months,
    totals: { expected: total("expected"), paid: total("paid"), outstanding: total("outstanding") },
    counts: { PAID: count("PAID"), PARTIAL: count("PARTIAL"), UNPAID: count("UNPAID") },
  };
}

/** Change one month's expected amount (e.g. a hardship reduction or waiver to 0). Never below what is paid. */
export function overrideExpected(
  db: Pick<PrismaClient, "$transaction">, actorId: string, contributionId: string, amount: string, reason: string,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "MonthlyContribution" WHERE id = ${contributionId} FOR UPDATE`;
    const c = await tx.monthlyContribution.findUnique({
      where: { id: contributionId },
      select: { expectedAmount: true, amountVaries: true, period: true, allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } } },
    });
    if (!c) throw new ServiceError("Month not found.");
    if (c.amountVaries) throw new ServiceError("This donor's amount varies, so there is no fixed amount to change.");
    const paid = sum(c.allocations);
    if (paid.gt(amount)) throw new ServiceError(`৳${paid.toFixed(2)} is already paid for this month; the amount cannot be lower.`);
    await tx.monthlyContribution.update({ where: { id: contributionId }, data: { expectedAmount: amount, overrideReason: reason } });
    await tx.auditLog.create({
      data: {
        actorId, action: "CONTRIBUTION_OVERRIDDEN", entityType: "MonthlyContribution", entityId: contributionId, reason,
        before: { expectedAmount: c.expectedAmount.toFixed(2) },
        after: { expectedAmount: amount, period: formatPeriod(c.period) },
      },
    });
  });
}

// ─── Date-range report ───────────────────────────────────────────────────────

const later = (a: Date, b: Date) => (a > b ? a : b);

/** Inclusive Asia/Dhaka date range given as "YYYY-MM-DD" strings. */
export async function rangeReport(db: Db, from: string, to: string) {
  const dayMs = 86_400_000;
  // Receipts carry timestamps (Dhaka midnight of the received day); expenses carry DATE values.
  const receiptsFrom = new Date(`${from}T00:00:00+06:00`);
  const receiptsTo = new Date(new Date(`${to}T00:00:00+06:00`).getTime() + dayMs);
  const [receipts, expenses] = await Promise.all([
    db.receipt.findMany({
      where: { voidedAt: null, receivedAt: { gte: later(receiptsFrom, startInstant()), lt: receiptsTo } },
      orderBy: { receivedAt: "asc" },
      select: {
        receivedAt: true, amount: true, channel: true, reference: true,
        user: { select: { name: true } }, account: { select: { name: true } },
        allocations: { select: { amount: true, contribution: { select: { period: true } } } },
      },
    }),
    db.expense.findMany({
      where: { voidedAt: null, date: { gte: later(new Date(`${from}T00:00:00Z`), startPeriod()), lte: new Date(`${to}T00:00:00Z`) } },
      orderBy: { date: "asc" },
      select: { date: true, amount: true, category: true, description: true, reference: true },
    }),
  ]);
  const group = <T extends { amount: Prisma.Decimal }>(xs: T[], key: (x: T) => string) => {
    const m = new Map<string, Prisma.Decimal>();
    for (const x of xs) m.set(key(x), (m.get(key(x)) ?? ZERO()).plus(x.amount));
    return [...m.entries()].sort((a, b) => b[1].comparedTo(a[1]));
  };
  const totalIn = sum(receipts);
  const totalOut = sum(expenses);
  return {
    receipts, expenses,
    totals: { in: totalIn, out: totalOut, net: totalIn.minus(totalOut) },
    byDonor: group(receipts, (r) => r.user.name),
    byCategory: group(expenses, (e) => e.category),
  };
}

// ─── One donor's history ─────────────────────────────────────────────────────

const DHAKA_MS = 6 * 60 * 60 * 1000;
/** Dhaka midnight at the start of a period, as an instant. */
const periodStart = (p: Date) => new Date(p.getTime() - DHAKA_MS);

/**
 * Everything the admin needs about one donor: months (with paid/outstanding) and receipts,
 * optionally limited to an inclusive period range. Credit is the donor's unapplied receipt money
 * across all time, since it can be applied to any month.
 */
export async function donorHistory(
  db: Pick<PrismaClient, "user" | "monthlyContribution" | "donationConfirmation" | "receipt">,
  userId: string,
  range: { from?: Date; to?: Date } = {},
) {
  const user = await db.user.findFirst({
    where: { id: userId, role: "DONOR" },
    select: {
      id: true, name: true, email: true, phone: true, status: true,
      defaultAmount: true, amountVaries: true, proposedAmount: true, createdAt: true, approvedAt: true,
    },
  });
  if (!user) return null;

  const receivedAt = {
    gte: range.from ? periodStart(notBeforeStart(range.from)) : startInstant(),
    lt: range.to && periodStart(addMonths(range.to, 1)),
  };
  const [months, receipts, live] = await Promise.all([
    donorMonths(db, userId, range),
    db.receipt.findMany({
      where: { userId, receivedAt },
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true, amount: true, receivedAt: true, channel: true, reference: true, voidedAt: true, voidReason: true,
        account: { select: { name: true } },
        allocations: { orderBy: { contribution: { period: "asc" } }, select: { amount: true, contribution: { select: { period: true } } } },
      },
    }),
    db.receipt.findMany({
      where: { userId, voidedAt: null, receivedAt: { gte: startInstant() } },
      select: { amount: true, allocations: { select: { amount: true } } },
    }),
  ]);

  const total = (k: "expected" | "paid") => months.reduce((s, m) => s.plus(m[k]), ZERO());
  const expected = total("expected");
  const paid = total("paid");
  const outstanding = months.reduce((s, m) => s.plus(Prisma.Decimal.max(m.expected.minus(m.paid), 0)), ZERO());
  const credit = live.reduce((s, r) => s.plus(r.amount.minus(sum(r.allocations))), ZERO());

  return {
    user,
    months: months.map((m) => ({ ...m, outstanding: Prisma.Decimal.max(m.expected.minus(m.paid), 0) })),
    receipts,
    totals: { expected, paid, outstanding, credit, fullyPaid: months.filter((m) => m.status === "PAID").length },
  };
}

// ─── Fund overview (read-only transparency view for donors) ─────────────────

export type FundMonth = {
  period: Date; raised: Prisma.Decimal; expensed: Prisma.Decimal; net: Prisma.Decimal;
  due: Prisma.Decimal; collected: Prisma.Decimal;
};

/**
 * Money in (receipts, by the Dhaka month they arrived) and out (expenses, by their date) per month,
 * plus dues vs collected. All-time totals ignore the range; months and expenses follow it.
 * Voided rows, and anything before the fund's start month, are excluded everywhere.
 */
export async function fundOverview(db: Db, range: { from?: Date; to?: Date } = {}, now = new Date()) {
  const [receipts, expenses, contributions] = await Promise.all([
    db.receipt.findMany({ where: { voidedAt: null, receivedAt: { gte: startInstant() } }, select: { amount: true, receivedAt: true } }),
    db.expense.findMany({
      where: { voidedAt: null, date: { gte: startPeriod() } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: { id: true, amount: true, date: true, category: true, description: true },
    }),
    db.monthlyContribution.findMany({
      where: { period: { gte: startPeriod() } },
      select: { period: true, expectedAmount: true, allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } } },
    }),
  ]);

  const expenseMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); // DATE column
  const byMonth = new Map<number, FundMonth>();
  const row = (period: Date) => {
    const k = period.getTime();
    if (!byMonth.has(k)) byMonth.set(k, { period, raised: ZERO(), expensed: ZERO(), net: ZERO(), due: ZERO(), collected: ZERO() });
    return byMonth.get(k)!;
  };
  for (const r of receipts) { const m = row(currentPeriod(r.receivedAt)); m.raised = m.raised.plus(r.amount); }
  for (const e of expenses) { const m = row(expenseMonth(e.date)); m.expensed = m.expensed.plus(e.amount); }
  for (const c of contributions) {
    const m = row(c.period);
    m.due = m.due.plus(c.expectedAmount);
    m.collected = m.collected.plus(sum(c.allocations));
  }

  // Every month from the first activity to this month, so quiet months show as zero.
  const keys = [...byMonth.keys()].sort((a, b) => a - b);
  const first = keys.length ? new Date(keys[0]) : null;
  const all: FundMonth[] = [];
  if (first) {
    for (let p = first; p <= currentPeriod(now); p = addMonths(p, 1)) all.unshift(row(p));
  }
  for (const m of all) m.net = m.raised.minus(m.expensed);

  const inRange = (p: Date) => (!range.from || p >= range.from) && (!range.to || p <= range.to);
  const months = all.filter((m) => inRange(m.period));
  const total = (xs: FundMonth[], k: "raised" | "expensed" | "due" | "collected") => xs.reduce((s, m) => s.plus(m[k]), ZERO());
  const raised = total(all, "raised");
  const expensed = total(all, "expensed");

  return {
    since: first,
    allTime: { raised, expensed, balance: raised.minus(expensed) },
    // The current month, whatever range is selected (all is newest first and ends at this month).
    thisMonth: all[0] ?? { period: currentPeriod(now), raised: ZERO(), expensed: ZERO(), net: ZERO(), due: ZERO(), collected: ZERO() },
    months,
    range: {
      raised: total(months, "raised"), expensed: total(months, "expensed"),
      net: total(months, "raised").minus(total(months, "expensed")),
      due: total(months, "due"), collected: total(months, "collected"),
    },
    expenses: expenses.filter((e) => inRange(expenseMonth(e.date))),
  };
}

// ─── Fund summary (the dashboard cards, shared by admin and donors) ─────────

/**
 * The numbers behind the dashboard cards, identical for admin and donors:
 * this month's dues (collected / still to collect / counts), this month's expenses,
 * and collection and expenses since the start. Aggregates only: no personal details.
 */
export async function fundSummary(db: Db, now = new Date()) {
  const period = currentPeriod(now);
  const from = `${formatPeriod(period)}-01`;
  const to = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  const [month, flow, fund] = await Promise.all([monthReport(db, period), rangeReport(db, from, to), fundOverview(db, {}, now)]);
  return {
    period,
    range: { from, to },
    month: {
      due: month.totals.expected,
      collected: month.totals.paid,
      toCollect: month.totals.outstanding,
      counts: month.counts,
    },
    expenses: { total: flow.totals.out, count: flow.expenses.length, topCategories: flow.byCategory.slice(0, 3) },
    since: fund.since,
    allTime: { collected: fund.allTime.raised, expenses: fund.allTime.expensed },
  };
}
export type FundSummary = Awaited<ReturnType<typeof fundSummary>>;
