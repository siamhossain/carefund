import { beforeStart, startLabel } from "@/lib/start-month";
import { currentPeriod } from "@/lib/period";
import type { Email } from "@/server/email";

import { appUrl, button, COLORS, escape, firstName, layout } from "./layout";

/** "You're approved": sent once, when an admin approves a registration. */
export function approvedEmail(name: string, now = new Date()): Pick<Email, "subject" | "text" | "html"> {
  const first = firstName(name);
  const link = `${appUrl()}/login`;
  const next = beforeStart(currentPeriod(now))
    ? `Your first donation is for ${startLabel()}. Nothing is due now.`
    : "Sign in to see this month's donation.";
  const tip = "Tip: on your home page, install the app and turn on notifications so you don't miss a reminder.";
  return {
    subject: "You're approved: welcome to CareFund",
    text: [`Hi ${first},`, "", "Your CareFund account is approved. You can sign in now:", link, "", next, "", tip].join("\n"),
    html: layout({
      preheader: `Your account is approved. ${next}`,
      body: `
        <div style="display:inline-block;background:${COLORS.mint};color:${COLORS.teal};font-size:13px;font-weight:bold;padding:6px 12px;border-radius:999px">&#10003; Approved</div>
        <p style="margin:16px 0 0;font-size:15px">Hi ${escape(first)},</p>
        <p style="margin:8px 0 0;font-size:15px;line-height:1.5">Your CareFund account is approved. ${escape(next)}</p>
        <p style="margin:24px 0">${button(link, "Sign in")}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:${COLORS.muted}">${escape(tip)}</p>`,
    }),
  };
}
