import "server-only";

import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { formatDate } from "@/lib/date";
import { periodLabel } from "@/lib/period";
import { receiptNo } from "@/lib/receipt-no";
import { sendEmail } from "@/server/email";
import { receiptEmail } from "@/server/emails/receipt";
import { sendPush } from "@/server/push";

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
