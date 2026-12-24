import type { Email } from "@/server/email";

import { button, COLORS, escape, firstName, layout } from "./layout";

/** "Confirm your email" message with a button and a plain-text fallback. */
export function verificationEmail(name: string, url: string): Pick<Email, "subject" | "text" | "html"> {
  const first = firstName(name);
  return {
    subject: "Confirm your email for CareFund",
    text: [
      `Hi ${first},`,
      "",
      "Thanks for registering with CareFund. Please confirm your email address by opening this link:",
      url,
      "",
      "The link works for 24 hours. After that, an admin will review your registration.",
      "If you did not register, you can ignore this email.",
    ].join("\n"),
    html: layout({
      preheader: "Confirm your email to finish registering.",
      body: `
        <p style="margin:0;font-size:15px">Hi ${escape(first)},</p>
        <p style="margin:12px 0 0;font-size:15px;line-height:1.5">Thanks for registering. Please confirm your email address:</p>
        <p style="margin:24px 0">${button(url, "Confirm my email")}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:${COLORS.muted}">The link works for 24 hours. After that, an admin will review your registration.<br>If you did not register, you can ignore this email.</p>
        <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted};word-break:break-all">Button not working? Open this link:<br>${escape(url)}</p>`,
    }),
  };
}
