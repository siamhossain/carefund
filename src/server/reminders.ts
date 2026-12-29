import "server-only";

import { Prisma, type PrismaClient, type ReminderChannel } from "@/generated/prisma/client";
import { currentPeriod, formatPeriod, periodLabel, todayInDhaka } from "@/lib/period";
import { beforeStart } from "@/lib/start-month";
import { sendEmail } from "@/server/email";
import { type ReminderData, type ReminderKind, reminderEmail, reminderMessage } from "@/server/emails/reminder";
import { sendPush } from "@/server/push";
import { generateMonth } from "@/server/services/contributions";

type Db = PrismaClient;

/**
 * Which reminders go out on which day of the month (Asia/Dhaka). Phone notifications on all four
 * days, email only on the 1st and the 10th so inboxes aren't flooded.
 */
export const SCHEDULE: Record<number, { kind: ReminderKind; channels: ReminderChannel[] }> = {
  1: { kind: "due", channels: ["EMAIL", "PUSH"] },
  5: { kind: "reminder", channels: ["PUSH"] },
  8: { kind: "reminder", channels: ["PUSH"] },
  10: { kind: "last", channels: ["EMAIL", "PUSH"] },
};

export type UnpaidDonor = { id: string; name: string; email: string } & Pick<ReminderData, "expected" | "outstanding" | "amountVaries">;

/**
 * Active donors who still owe something for `period` ("amount varies" donors: who sent nothing yet). Donors who confirmed in the app and are
 * waiting for verification are left out: they already said they paid.
 */
export async function unpaidDonors(db: Db, period: Date): Promise<UnpaidDonor[]> {
  if (beforeStart(period)) return [];
  const rows = await db.monthlyContribution.findMany({
    where: {
      period,
      user: { role: "DONOR", status: "ACTIVE", confirmations: { none: { period, status: "PENDING" } } },
    },
    orderBy: { user: { name: "asc" } },
    select: {
      expectedAmount: true,
      amountVaries: true,
      allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } },
      user: { select: { id: true, name: true, email: true } },
    },
  });
  return rows.flatMap((r) => {
    const paid = r.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
    const outstanding = r.expectedAmount.minus(paid);
    return outstanding.gt(0) || (r.amountVaries && paid.lte(0))
      ? [{ ...r.user, expected: r.expectedAmount.toFixed(2), outstanding: outstanding.toFixed(2), amountVaries: r.amountVaries }]
      : [];
  });
}

export type ReminderRun = {
  period: string; // "2026-12"
  slot: string | null; // null: not a reminder day
  donors: number; // unpaid donors this run looked at
  sent: Record<ReminderChannel, number>;
  alreadySent: number; // skipped because this exact reminder went out before
  failed: number;
};

/** Send one reminder; false when there was nobody to reach (no phone with notifications on). */
async function deliver(db: Db, channel: ReminderChannel, kind: ReminderKind, donor: UnpaidDonor, month: string) {
  if (channel === "EMAIL") {
    await sendEmail({ to: donor.email, toName: donor.name, ...reminderEmail(kind, { ...donor, month }) });
    return true;
  }
  const { title, body } = reminderMessage(kind, { ...donor, month });
  return (await sendPush(db, donor.id, { title, body, url: "/donor", tag: "reminder" })) > 0;
}

/**
 * Send the reminders due right now. The daily cron calls it with no `manualBy`: it does nothing
 * except on the 1st, 5th, 8th and 10th. The admin's "Send reminders now" passes `manualBy`
 * (email + phone, at most once per day).
 *
 * Each reminder is claimed in ReminderLog (UNIQUE) before sending, so overlapping or repeated
 * runs never send it twice; if sending fails the claim is released so a later run can retry.
 */
export async function runReminders(db: Db, { now = new Date(), manualBy }: { now?: Date; manualBy?: string } = {}): Promise<ReminderRun> {
  const period = currentPeriod(now);
  const today = todayInDhaka(now);
  const day = Number(today.slice(8, 10));
  const plan = manualBy
    ? { slot: `manual-${today}`, kind: "reminder" as const, channels: ["EMAIL", "PUSH"] as ReminderChannel[] }
    : SCHEDULE[day] && { slot: `day-${day}`, ...SCHEDULE[day] };

  const run: ReminderRun = { period: formatPeriod(period), slot: plan?.slot ?? null, donors: 0, sent: { EMAIL: 0, PUSH: 0 }, alreadySent: 0, failed: 0 };
  if (!plan) return run;

  await generateMonth(db, { period }); // make sure this month's dues exist (idempotent)
  const donors = await unpaidDonors(db, period);
  run.donors = donors.length;
  const month = periodLabel(period);
  const withPhone = new Set(
    (await db.pushSubscription.findMany({ where: { userId: { in: donors.map((d) => d.id) } }, select: { userId: true } })).map((s) => s.userId),
  );

  for (const donor of donors) {
    for (const channel of plan.channels) {
      if (channel === "PUSH" && !withPhone.has(donor.id)) continue;
      const key = { userId: donor.id, period, slot: plan.slot, channel };
      try {
        await db.reminderLog.create({ data: key });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          run.alreadySent++;
          continue;
        }
        throw err;
      }
      try {
        if (await deliver(db, channel, plan.kind, donor, month)) {
          run.sent[channel]++;
        } else {
          // Every device had expired: release the claim so it isn't counted as sent.
          await db.reminderLog.delete({ where: { userId_period_slot_channel: key } }).catch(() => {});
        }
      } catch (err) {
        run.failed++;
        console.error(`[reminders] ${channel} to ${donor.id} failed:`, err);
        await db.reminderLog.delete({ where: { userId_period_slot_channel: key } }).catch(() => {});
      }
    }
  }

  if (run.sent.EMAIL + run.sent.PUSH + run.failed > 0) {
    await db.auditLog.create({
      data: {
        actorId: manualBy ?? null, action: "REMINDERS_SENT", entityType: "Period", entityId: run.period,
        after: { slot: plan.slot, donors: run.donors, email: run.sent.EMAIL, push: run.sent.PUSH, failed: run.failed },
      },
    });
  }
  return run;
}
