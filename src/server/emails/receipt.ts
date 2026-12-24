import { formatTaka } from "@/lib/money";
import type { Email } from "@/server/email";

import { appUrl, button, COLORS, escape, firstName, layout } from "./layout";

export type ReceiptEmailData = {
  name: string;
  userId: string;
  receiptNo: string;
  amount: string; // "1000.00"
  receivedOn: string; // "22/12/2026"
  channel: "BKASH" | "BANK" | "CASH";
  reference: string | null;
  /** Months this payment went to, with what is still due on each afterwards. */
  months: { label: string; amount: string; stillDue: string }[];
  credit: string; // "0.00" when nothing extra
};

const CHANNEL = { BKASH: "bKash", BANK: "Bank", CASH: "Cash" } as const;
const isZero = (s: string) => Number(s) === 0;

/** "Payment received" digital receipt, sent when an admin verifies or records a payment. */
export function receiptEmail(d: ReceiptEmailData): Pick<Email, "subject" | "text" | "html"> {
  const first = firstName(d.name);
  const forWhat = d.months.length ? d.months.map((m) => m.label).join(", ") : "your donations";
  type Line = { text: string; kind: "paid" | "due" | "credit" };
  const status: Line[] = [
    ...d.months.map((m): Line => isZero(m.stillDue)
      ? { text: `${m.label} fully paid`, kind: "paid" }
      : { text: `${formatTaka(m.stillDue)} still due for ${m.label}`, kind: "due" }),
    ...(isZero(d.credit) ? [] : [{ text: `${formatTaka(d.credit)} kept as credit`, kind: "credit" } as Line]),
  ];
  const link = `${appUrl()}/donor/donors/${d.userId}`;

  const rows: [string, string][] = [
    ["Receipt no.", d.receiptNo],
    ["Received on", d.receivedOn],
    ["Paid via", CHANNEL[d.channel]],
    ...(d.reference ? [["Reference", d.reference] as [string, string]] : []),
  ];
  const row = (k: string, v: string, strong = false) => `
    <tr>
      <td style="padding:7px 0;font-size:14px;color:${COLORS.muted}">${escape(k)}</td>
      <td align="right" style="padding:7px 0;font-size:14px;${strong ? "font-weight:bold;" : ""}color:${COLORS.ink}">${escape(v)}</td>
    </tr>`;
  const color = { paid: COLORS.teal, due: "#B45309", credit: COLORS.ink };
  const statusHtml = status
    .map(({ text, kind }) => `<div style="margin-top:6px;font-size:14px;font-weight:bold;color:${color[kind]}">${kind === "paid" ? "&#10003; " : ""}${escape(text)}</div>`)
    .join("");

  return {
    subject: `Payment received: ${formatTaka(d.amount)} for ${forWhat}`,
    text: [
      `Hi ${first},`,
      "",
      `We received your payment of ${formatTaka(d.amount)}. Thank you!`,
      "",
      ...rows.map(([k, v]) => `${k}: ${v}`),
      ...d.months.map((m) => `For ${m.label}: ${formatTaka(m.amount)}`),
      "",
      ...status.map((l) => l.text),
      "",
      `See all your payments: ${link}`,
      "",
      "Keep this email as your receipt.",
    ].join("\n"),
    html: layout({
      preheader: `${formatTaka(d.amount)} received${d.months.length ? ` for ${forWhat}` : ""}. Thank you!`,
      body: `
        <div style="display:inline-block;background:${COLORS.mint};color:${COLORS.teal};font-size:13px;font-weight:bold;padding:6px 12px;border-radius:999px">&#10003; Payment received</div>
        <p style="margin:16px 0 0;font-size:16px">Thank you, ${escape(first)}!</p>
        <p style="margin:6px 0 0;font-size:34px;font-weight:bold;color:${COLORS.ink}">${escape(formatTaka(d.amount))}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border-top:1px solid ${COLORS.line}">
          ${rows.map(([k, v]) => row(k, v)).join("")}
        </table>
        ${d.months.length ? `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px;border-top:1px dashed ${COLORS.line}">
          ${d.months.map((m) => row(`For ${m.label}`, formatTaka(m.amount), true)).join("")}
        </table>` : ""}
        <div style="margin-top:12px;background:${COLORS.page};border-radius:12px;padding:10px 14px 12px">${statusHtml}</div>
        <p style="margin:24px 0 0">${button(link, "View my payments")}</p>`,
      footer: "Keep this email as your receipt. · CareFund",
    }),
  };
}
