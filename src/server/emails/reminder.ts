import { formatTaka } from "@/lib/money";
import type { Email } from "@/server/email";

import { appUrl, button, COLORS, escape, firstName, layout } from "./layout";

/** due = 1st of the month, reminder = 5th / 8th / admin button, last = 10th. */
export type ReminderKind = "due" | "reminder" | "last";

export type ReminderData = {
  name: string;
  month: string; // "December 2026"
  expected: string; // "1000.00"
  outstanding: string; // what is still due, "400.00"
  amountVaries?: boolean; // no fixed amount: never mention one
};

const isPartial = (d: ReminderData) => !d.amountVaries && Number(d.outstanding) < Number(d.expected);

/** Short title + line, shared by the email and the phone notification. */
export function reminderMessage(kind: ReminderKind, d: ReminderData) {
  if (d.amountVaries) {
    return {
      due: { title: `${d.month} donation is due`, body: "After paying, open CareFund and tap Confirm." },
      reminder: { title: `Reminder: your ${d.month} donation is waiting`, body: "Already paid? Open CareFund and tap Confirm." },
      last: { title: `Last reminder: ${d.month} donation`, body: "Please pay today, then tap Confirm in CareFund." },
    }[kind];
  }
  const amount = formatTaka(d.outstanding);
  const left = isPartial(d) ? `${amount} left` : amount;
  switch (kind) {
    case "due":
      return { title: `${d.month} donation is due: ${left}`, body: "After paying, open CareFund and tap Confirm." };
    case "reminder":
      return { title: `Reminder: ${d.month} donation (${left}) is still due`, body: "Already paid? Open CareFund and tap Confirm." };
    case "last":
      return { title: `Last reminder: ${d.month} donation (${left})`, body: "Please pay today, then tap Confirm in CareFund." };
  }
}

export function reminderEmail(kind: ReminderKind, d: ReminderData): Pick<Email, "subject" | "text" | "html"> {
  const first = firstName(d.name);
  const { title } = reminderMessage(kind, d);
  const link = `${appUrl()}/donor`;
  const partial = isPartial(d);
  const badge = { due: "New month", reminder: "Reminder", last: "Last reminder" }[kind];
  const intro = {
    due: `Your donation for ${d.month} is due.`,
    reminder: `Just a reminder: your donation for ${d.month} is still due.`,
    last: `This is the last reminder for your ${d.month} donation.`,
  }[kind];
  const badgeStyle = kind === "last" ? "background:#FEF3C7;color:#B45309" : `background:${COLORS.mint};color:${COLORS.teal}`;

  return {
    subject: title,
    text: [
      `Hi ${first},`,
      "",
      intro,
      ...(d.amountVaries ? [] : [
        partial
          ? `Still due: ${formatTaka(d.outstanding)} (of ${formatTaka(d.expected)}).`
          : `Amount: ${formatTaka(d.outstanding)}.`,
        "",
      ]),
      "After you pay, open CareFund and tap Confirm so the admin can verify it:",
      link,
      "",
      "Already paid and confirmed? You can ignore this email; reminders stop once your payment is in.",
    ].join("\n"),
    html: layout({
      preheader: d.amountVaries ? intro : partial ? `${formatTaka(d.outstanding)} still due for ${d.month}.` : `${formatTaka(d.outstanding)} due for ${d.month}.`,
      body: `
        <div style="display:inline-block;${badgeStyle};font-size:13px;font-weight:bold;padding:6px 12px;border-radius:999px">${escape(badge)}</div>
        <p style="margin:16px 0 0;font-size:15px">Hi ${escape(first)},</p>
        <p style="margin:8px 0 0;font-size:15px;line-height:1.5">${escape(intro)}</p>
        ${d.amountVaries ? "" : `<div style="margin-top:18px;background:${COLORS.page};border:1px solid ${COLORS.line};border-radius:14px;padding:16px 18px">
          <div style="font-size:13px;color:${COLORS.muted}">${partial ? "Still due" : "Amount due"} · ${escape(d.month)}</div>
          <div style="margin-top:4px;font-size:30px;font-weight:bold;color:${COLORS.ink}">${escape(formatTaka(d.outstanding))}</div>
          ${partial ? `<div style="margin-top:2px;font-size:13px;color:${COLORS.muted}">You already paid ${escape(formatTaka((Number(d.expected) - Number(d.outstanding)).toFixed(2)))} of ${escape(formatTaka(d.expected))}. Thank you!</div>` : ""}
        </div>`}
        <p style="margin:18px 0 0;font-size:14px;line-height:1.5">After you pay, open CareFund and tap <b>Confirm</b> so the admin can verify it.</p>
        <p style="margin:20px 0 0">${button(link, "Open CareFund")}</p>`,
      footer: "You get this because your donation isn't marked as paid yet. Reminders stop once your payment is confirmed. · CareFund",
    }),
  };
}
