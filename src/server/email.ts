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
