import "server-only";

/**
 * The one place CareFund sends email. Uses Brevo's transactional API (works without owning a
 * domain). Swapping providers later (e.g. Resend once a domain exists) means changing only `deliver`.
 *
 * - Tests (NODE_ENV=test): nothing is sent; messages are kept in `outbox` for assertions.
 * - No BREVO_API_KEY (local dev without a key): the message is printed to the terminal.
 */
export type Email = { to: string; toName?: string; subject: string; text: string; html: string };

/** Messages "sent" during tests, newest last. */
export const outbox: Email[] = [];

export async function sendEmail(email: Email): Promise<void> {
  if (process.env.NODE_ENV === "test") {
    outbox.push(email);
    return;
  }
  const key = process.env.BREVO_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    console.info(`[email not configured] To: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n`);
    return;
  }
  await deliver(email, key, from, process.env.EMAIL_FROM_NAME || "CareFund");
}

async function deliver(email: Email, apiKey: string, fromEmail: string, fromName: string) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      to: [{ email: email.to, ...(email.toName ? { name: email.toName } : {}) }],
      subject: email.subject,
      textContent: email.text,
      htmlContent: email.html,
    }),
  });
  if (!res.ok) {
    // Never log the API key; Brevo's error body says what is wrong (e.g. unverified sender, blocked IP).
    throw new Error(`Brevo refused the email (${res.status}): ${await res.text()}`);
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** "Confirm your email" message with a button and a plain-text fallback. */
export function verificationEmail(name: string, url: string): Pick<Email, "subject" | "text" | "html"> {
  const first = name.trim().split(/\s+/)[0] || "there";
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
    html: `<!doctype html><html><body style="margin:0;background:#F4F8F8;font-family:Arial,Helvetica,sans-serif;color:#10302F">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px">
    <div style="background:#ffffff;border:1px solid #DCE7E7;border-radius:16px;padding:28px">
      <p style="margin:0 0 4px;font-size:20px;font-weight:bold;color:#0F766E">CareFund</p>
      <p style="margin:16px 0 0;font-size:15px">Hi ${escape(first)},</p>
      <p style="margin:12px 0 0;font-size:15px;line-height:1.5">Thanks for registering. Please confirm your email address:</p>
      <p style="margin:24px 0">
        <a href="${escape(url)}" style="display:inline-block;background:#0F766E;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">Confirm my email</a>
      </p>
      <p style="margin:0;font-size:13px;line-height:1.5;color:#536B6A">The link works for 24 hours. After that, an admin will review your registration.<br>If you did not register, you can ignore this email.</p>
      <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#536B6A;word-break:break-all">Button not working? Open this link:<br>${escape(url)}</p>
    </div>
  </div>
</body></html>`,
  };
}
