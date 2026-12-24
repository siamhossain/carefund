/**
 * Shared look for every CareFund email: a teal header band, a white card, a footer.
 * Table-based with inline styles so it renders the same in Gmail, Outlook and phone mail apps.
 */

export const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

/** The site's address for links in emails (no trailing slash). */
export const appUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");

export const COLORS = { teal: "#0F766E", tealDark: "#115E59", ink: "#10302F", muted: "#536B6A", line: "#DCE7E7", page: "#F4F8F8", mint: "#E6F4F1" };

export function button(href: string, label: string) {
  return `<a href="${escape(href)}" style="display:inline-block;background:${COLORS.teal};color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:10px">${escape(label)}</a>`;
}

/**
 * Wrap `body` (trusted HTML built by our templates, with user text already escaped).
 * `preheader` is the grey preview line mail apps show next to the subject.
 */
export function layout({ preheader, body, footer }: { preheader: string; body: string; footer?: string }) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:${COLORS.page};font-family:Arial,Helvetica,sans-serif;color:${COLORS.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page}">
  <tr><td align="center" style="padding:28px 14px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px;background:#ffffff;border:1px solid ${COLORS.line};border-radius:18px;overflow:hidden">
      <tr><td style="background:${COLORS.teal};background-image:linear-gradient(135deg,${COLORS.teal},${COLORS.tealDark});padding:18px 26px">
        <span style="font-size:20px;font-weight:bold;color:#ffffff;letter-spacing:0.2px">&#9829;&nbsp; CareFund</span>
      </td></tr>
      <tr><td style="padding:26px">${body}</td></tr>
      <tr><td style="border-top:1px solid ${COLORS.line};padding:14px 26px;font-size:12px;line-height:1.5;color:${COLORS.muted}">
        ${footer ?? "CareFund · private medical-donation fund"}
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}
