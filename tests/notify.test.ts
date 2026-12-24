import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { outbox } from "@/server/email";
import { sendReceiptEmail } from "@/server/notify";
import { recordReceipt, type ReceiptInput, verifyConfirmation, voidReceipt } from "@/server/services/receipts";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
const DONOR = "donor-r";

let admin: { id: string };
let input: (amount: string) => ReceiptInput;

beforeEach(async () => {
  outbox.length = 0;
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  await testDb.user.create({
    data: { id: DONOR, name: "Rina Akter", email: "rina@x.test", status: "ACTIVE", defaultAmount: "1000.00", emailVerified: true },
  });
  await testDb.monthlyContribution.create({ data: { userId: DONOR, period: DEC, expectedAmount: "1000.00" } });
  const account = await testDb.fundAccount.create({ data: { name: "Personal bKash 017", type: "BKASH" } });
  input = (amount) => ({ amount, accountId: account.id, receivedAt: new Date(Date.UTC(2026, 11, 22)), reference: "TRX9" });
});
afterAll(() => testDb.$disconnect());

describe("receipt email", () => {
  it("sends a full payment receipt to the donor", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"));
    expect(await sendReceiptEmail(testDb, receipt.id)).toBe(true);

    expect(outbox).toHaveLength(1);
    const mail = outbox[0];
    expect(mail).toMatchObject({ to: "rina@x.test", toName: "Rina Akter", subject: "Payment received: ৳1,000.00 for December 2026" });
    expect(mail.text).toContain(`Receipt no.: CF-${receipt.id.slice(-6).toUpperCase()}`);
    expect(mail.text).toContain("Received on: 22/12/2026");
    expect(mail.text).toContain("Paid via: bKash");
    expect(mail.text).toContain("Reference: TRX9");
    expect(mail.text).toContain("December 2026 fully paid");
    expect(mail.text).toContain(`/donor/donors/${DONOR}`);
    expect(mail.html).toContain("Thank you, Rina!");
    // Privacy: the fund's account name is never shown to donors.
    expect(mail.html).not.toContain("Personal bKash 017");
  });

  it("shows what is still due after a part payment, and credit after an overpayment", async () => {
    const part = await recordReceipt(testDb, admin.id, DONOR, DEC, input("600.00"));
    await sendReceiptEmail(testDb, part.receipt.id);
    expect(outbox[0].text).toContain("৳400.00 still due for December 2026");

    const rest = await recordReceipt(testDb, admin.id, DONOR, DEC, input("600.00"));
    await sendReceiptEmail(testDb, rest.receipt.id);
    expect(outbox[1].text).toContain("December 2026 fully paid");
    expect(outbox[1].text).toContain("৳200.00 kept as credit");
    expect(outbox[1].text).toContain("For December 2026: ৳400.00");
  });

  it("works for a verified confirmation", async () => {
    const c = await testDb.donationConfirmation.create({ data: { userId: DONOR, period: DEC } });
    const { receipt } = await verifyConfirmation(testDb, admin.id, c.id, input("1000.00"));
    expect(await sendReceiptEmail(testDb, receipt.id)).toBe(true);
    expect(outbox[0].subject).toContain("December 2026");
  });

  it("sends nothing for a voided or missing receipt, and never throws", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"));
    await voidReceipt(testDb, admin.id, receipt.id, "Wrong donor");
    expect(await sendReceiptEmail(testDb, receipt.id)).toBe(false);
    expect(await sendReceiptEmail(testDb, "does-not-exist")).toBe(false);
    expect(outbox).toHaveLength(0);
  });

  it("escapes donor-entered text in the HTML", async () => {
    await testDb.user.update({ where: { id: DONOR }, data: { name: "<b>Evil</b>" } });
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("1000.00"), reference: "<script>x</script>" });
    await sendReceiptEmail(testDb, receipt.id);
    expect(outbox[0].html).not.toContain("<script>");
    expect(outbox[0].html).not.toContain("<b>Evil");
  });
});
