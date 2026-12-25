import type { Email } from "@/server/email";

import { appUrl, button, COLORS, escape, firstName, layout } from "./layout";

/** "Reset your password" link (valid 1 hour, single use). */
export function resetPasswordEmail(name: string, url: string): Pick<Email, "subject" | "text" | "html"> {
  const first = firstName(name);
  return {
    subject: "Reset your CareFund password",
    text: [
      `Hi ${first},`,
      "",
      "Someone (hopefully you) asked to reset your CareFund password. Open this link to set a new one:",
      url,
      "",
      "The link works for 1 hour and only once.",
      "If you didn't ask for this, ignore this email; your password stays the same.",
    ].join("\n"),
    html: layout({
      preheader: "Set a new password. The link works for 1 hour.",
      body: `
        <p style="margin:0;font-size:15px">Hi ${escape(first)},</p>
        <p style="margin:12px 0 0;font-size:15px;line-height:1.5">Someone (hopefully you) asked to reset your CareFund password.</p>
        <p style="margin:24px 0">${button(url, "Set a new password")}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:${COLORS.muted}">The link works for <b>1 hour</b> and only once.<br>Didn't ask for this? Ignore this email; your password stays the same.</p>
        <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted};word-break:break-all">Button not working? Open this link:<br>${escape(url)}</p>`,
    }),
  };
}

/** Security notice after a password change. */
export function passwordChangedEmail(name: string): Pick<Email, "subject" | "text" | "html"> {
  const first = firstName(name);
  const link = `${appUrl()}/login`;
  return {
    subject: "Your CareFund password was changed",
    text: [
      `Hi ${first},`,
      "",
      "Your CareFund password was just changed, and you were signed out on all devices.",
      `Sign in with your new password: ${link}`,
      "",
      "If this wasn't you, contact the admin right away.",
    ].join("\n"),
    html: layout({
      preheader: "Your password was changed. If this wasn't you, contact the admin.",
      body: `
        <div style="display:inline-block;background:${COLORS.mint};color:${COLORS.teal};font-size:13px;font-weight:bold;padding:6px 12px;border-radius:999px">&#10003; Password changed</div>
        <p style="margin:16px 0 0;font-size:15px">Hi ${escape(first)},</p>
        <p style="margin:8px 0 0;font-size:15px;line-height:1.5">Your CareFund password was just changed, and you were signed out on all devices.</p>
        <p style="margin:22px 0">${button(link, "Sign in")}</p>
        <div style="background:#FEF3C7;color:#B45309;border-radius:12px;padding:10px 14px;font-size:14px;font-weight:bold">Wasn't you? Contact the admin right away.</div>`,
    }),
  };
}
