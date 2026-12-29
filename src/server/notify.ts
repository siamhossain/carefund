import "server-only";

import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { formatDate } from "@/lib/date";
import { periodLabel } from "@/lib/period";
import { receiptNo } from "@/lib/receipt-no";
import { sendEmail } from "@/server/email";
import { approvedEmail } from "@/server/emails/approved";
import { receiptEmail } from "@/server/emails/receipt";
import { type PushMessage, sendPush } from "@/server/push";

type Db = Pick<PrismaClient, "receipt" | "pushSubscription">;

/**
 * Email the donor a digital receipt for a payment (plus a phone notification if they turned those on). Call it after the payment is saved; it never
 * throws, so a mail problem can't undo or block the admin's work (it is logged instead).
 * Voided receipts and non-donors get nothing.
 */
export async function sendReceiptEmail(db: Db, receiptId: string): Promise<boolean> {
  try {
    const r = await db.receipt.findUnique({
      where: { id: receiptId },
      select: {
        id: true, amount: true, receivedAt: true, channel: true, reference: true, voidedAt: true,
        user: { select: { id: true, name: true, email: true, role: true } },
        allocations: {
          orderBy: { contribution: { period: "asc" } },
          select: {
            amount: true,
            contribution: {
              select: {
                period: true, expectedAmount: true,
                allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } },
              },
            },
          },
        },
      },
    });
    if (!r || r.voidedAt || r.user.role !== "DONOR") return false;

    const allocated = r.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
    const mail = receiptEmail({
      name: r.user.name,
      userId: r.user.id,
      receiptNo: receiptNo(r.id),
      amount: r.amount.toFixed(2),
      receivedOn: formatDate(r.receivedAt),
      channel: r.channel,
      reference: r.reference,
      months: r.allocations.map((a) => {
        const paid = a.contribution.allocations.reduce((s, x) => s.plus(x.amount), new Prisma.Decimal(0));
        return {
          label: periodLabel(a.contribution.period),
          amount: a.amount.toFixed(2),
          stillDue: Prisma.Decimal.max(a.contribution.expectedAmount.minus(paid), 0).toFixed(2),
        };
      }),
      credit: r.amount.minus(allocated).toFixed(2),
    });
    // Phone first (instant, and independent of whether the email goes through).
    await sendPush(db, r.user.id, {
      title: mail.subject, body: "Thank you! Tap to see your payments.", url: `/donor/donors/${r.user.id}`, tag: `receipt-${r.id}`,
    }).catch((err) => console.error(`[receipt push] receipt ${receiptId}:`, err));
    await sendEmail({ to: r.user.email, toName: r.user.name, ...mail });
    return true;
  } catch (err) {
    console.error(`[receipt email] could not send for receipt ${receiptId}:`, err);
    return false;
  }
}

/** Tell a donor their registration was approved. Never throws: approval is already saved. */
export async function sendApprovedEmail(db: Pick<PrismaClient, "user">, userId: string): Promise<boolean> {
  try {
    const u = await db.user.findFirst({ where: { id: userId, role: "DONOR", status: "ACTIVE" }, select: { name: true, email: true } });
    if (!u) return false;
    await sendEmail({ to: u.email, toName: u.name, ...approvedEmail(u.name) });
    return true;
  } catch (err) {
    console.error(`[approved email] user ${userId}:`, err);
    return false;
  }
}

// ─── Admin phone notifications (no email) ────────────────────────────────────

type AdminDb = Pick<PrismaClient, "user" | "donationConfirmation" | "pushSubscription">;

/** Notify every active admin who turned notifications on. Returns how many devices got it. */
async function pushToAdmins(db: AdminDb, message: PushMessage) {
  const admins = await db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  const sent = await Promise.all(admins.map((a) => sendPush(db, a.id, message)));
  return sent.reduce((s, n) => s + n, 0);
}

/** A new donor confirmed their email, so an admin can approve them now. Never throws. */
export async function notifyAdminsNewDonor(db: AdminDb, userId: string): Promise<number> {
  try {
    const u = await db.user.findFirst({
      where: { id: userId, role: "DONOR", status: "PENDING_APPROVAL", emailVerified: true },
      select: { id: true, name: true, proposedAmount: true },
    });
    if (!u) return 0;
    return await pushToAdmins(db, {
      title: `New donor: ${u.name}`,
      body: `Email confirmed${u.proposedAmount ? `, offers ${formatTaka(u.proposedAmount)} a month` : ""}. Tap to approve.`,
      url: "/admin/users", tag: `new-donor-${u.id}`,
    });
  } catch (err) {
    console.error(`[admin push] new donor ${userId}:`, err);
    return 0;
  }
}

/** A donor tapped Confirm, so a payment is waiting to be verified. Never throws. */
export async function notifyAdminsConfirmation(db: AdminDb, confirmationId: string): Promise<number> {
  try {
    const c = await db.donationConfirmation.findFirst({
      where: { id: confirmationId, status: "PENDING" }, select: { period: true, user: { select: { id: true, name: true } } },
    });
    if (!c) return 0; // cancelled or already reviewed
    return await pushToAdmins(db, {
      title: `${c.user.name} confirmed a payment`,
      body: `For ${periodLabel(c.period)}. Tap to check and verify.`,
      url: "/admin/confirmations", tag: `confirmation-${c.user.id}`,
    });
  } catch (err) {
    console.error(`[admin push] confirmation ${confirmationId}:`, err);
    return 0;
  }
}
