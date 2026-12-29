import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { amountSchema, isBdMobile, nameSchema, normalizePhone, phoneSchema } from "@/lib/validation/users";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email";
import { passwordChangedEmail, resetPasswordEmail } from "@/server/emails/password";
import { verificationEmail } from "@/server/emails/verification";
import { notifyAdminsNewDonor } from "@/server/notify";

/**
 * Better Auth structuredClone()s user rows, and Prisma Decimal objects cannot be cloned, so its
 * client returns the User money columns as plain strings. The rest of the app keeps Decimals.
 */
const authDb = db.$extends({
  result: {
    user: {
      proposedAmount: { needs: { proposedAmount: true }, compute: (u) => u.proposedAmount?.toString() ?? null },
      defaultAmount: { needs: { defaultAmount: true }, compute: (u) => u.defaultAmount?.toString() ?? null },
    },
  },
});

export const auth = betterAuth({
  database: prismaAdapter(authDb as unknown as typeof db, { provider: "postgresql" }),

  // Profile changes go through the admin. Left open, a signed-in donor could call this directly to
  // set `amountVaries` (clearing their own dues) or take another donor's mobile number.
  disabledPaths: ["/update-user"],

  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    // New accounts start PENDING_APPROVAL; don't hand them a session at sign-up.
    autoSignIn: false,
    // No sign-in until the email link is clicked; then the admin approval step follows as before.
    requireEmailVerification: true,

    // "Forgot password?": a single-use link valid for 1 hour, sent by email.
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true, // sign out every device, so an old password stops working
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({ to: user.email, toName: user.name, ...resetPasswordEmail(user.name, url) });
    },
    onPasswordReset: async ({ user }) => {
      // Opening the emailed link proves the address works, so an unconfirmed email counts as confirmed.
      const { count } = await db.user.updateMany({ where: { id: user.id, emailVerified: false }, data: { emailVerified: true } });
      if (count > 0) await notifyAdminsNewDonor(db, user.id);
      await db.auditLog.create({
        data: { actorId: user.id, action: "PASSWORD_RESET", entityType: "User", entityId: user.id, reason: "Reset by the user with an emailed link" },
      });
      // A notice so the owner learns about a change they didn't make. Never fail the reset over it.
      await sendEmail({ to: user.email, toName: user.name, ...passwordChangedEmail(user.name) }).catch((err) =>
        console.error(`[password changed email] user ${user.id}:`, err),
      );
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true, // a sign-in attempt with an unconfirmed email sends a fresh link
    autoSignInAfterVerification: false,
    expiresIn: 60 * 60 * 24, // 24 hours
    // Runs once, the first time the link is opened: the donor is ready to approve.
    afterEmailVerification: async (user) => {
      await notifyAdminsNewDonor(db, user.id);
    },
    sendVerificationEmail: async ({ user, url }) => {
      // Links re-sent from a sign-in attempt carry no callbackURL ("/"); land them on the confirmation page too.
      const link = new URL(url);
      if ((link.searchParams.get("callbackURL") ?? "/") === "/") link.searchParams.set("callbackURL", "/email-verified");
      await sendEmail({ to: user.email, toName: user.name, ...verificationEmail(user.name, link.toString()) });
    },
  },

  user: {
    // `input: false`: clients can never set these through sign-up or update-user.
    additionalFields: {
      role: { type: ["ADMIN", "DONOR"], required: true, defaultValue: "DONOR", input: false },
      status: {
        type: ["PENDING_APPROVAL", "ACTIVE", "REJECTED", "INACTIVE"],
        required: true,
        defaultValue: "PENDING_APPROVAL",
        input: false,
      },
      // Sent by the registration form; validated and normalized in databaseHooks.user.create.
      // `returned: false` keeps them out of session responses.
      phone: { type: "string", required: false, input: true, returned: false },
      proposedAmount: { type: "string", required: false, input: true, returned: false },
      // The donor's request on the form; it has no effect until an admin approves (and may untick) it.
      amountVaries: { type: "boolean", required: false, input: true, returned: false },
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh expiry at most daily
  },

  // Applies to HTTP requests to /api/auth/* (server-side auth.api calls are not limited).
  // Stored in Postgres so limits survive restarts and dev hot reloads.
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60 * 60, max: 5 },
      "/send-verification-email": { window: 60 * 10, max: 3 },
      "/request-password-reset": { window: 60 * 10, max: 3 },
      "/reset-password": { window: 60 * 10, max: 10 },
    },
  },

  hooks: {
    // Sign in with a mobile number too: the form sends it in the `email` field, and here it is
    // swapped for that donor's email before the normal email + password check (same rate limit).
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const typed = String(ctx.body?.email ?? "").trim();
      if (typed.includes("@")) return;
      const phone = normalizePhone(typed);
      if (!isBdMobile(phone)) return; // not an email or a mobile number: Better Auth rejects it
      const users = await db.user.findMany({ where: { phone }, select: { email: true }, take: 2 });
      // Unknown number, or (older data) shared by two accounts: same answer as a wrong password.
      if (users.length !== 1) {
        throw new APIError("UNAUTHORIZED", { message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" });
      }
      return { context: { body: { ...ctx.body, email: users[0].email } } };
    }),
  },

  databaseHooks: {
    user: {
      create: {
        // Runs for every Better Auth sign-up (admin:create writes directly and skips this).
        before: async (user) => {
          const name = nameSchema.safeParse(user.name ?? "");
          const phone = phoneSchema.safeParse(String(user.phone ?? ""));
          const amount = amountSchema.safeParse(String(user.proposedAmount ?? ""));
          const problem = [name, phone, amount].find((r) => !r.success);
          if (problem && !problem.success) {
            throw new APIError("BAD_REQUEST", { message: problem.error.issues[0].message });
          }
          // The mobile number signs in too, so it must belong to one account only.
          if (await db.user.findFirst({ where: { phone: phone.data }, select: { id: true } })) {
            throw new APIError("BAD_REQUEST", { message: "This mobile number is already registered. Sign in instead." });
          }
          return {
            data: {
              ...user,
              name: name.data,
              phone: phone.data,
              proposedAmount: amount.data,
              amountVaries: user.amountVaries === true,
              role: "DONOR",
              status: "PENDING_APPROVAL",
            },
          };
        },
      },
    },
    session: {
      create: {
        // Deactivated donors cannot sign in. Pending/rejected users may, so they can see their status page.
        before: async (session) => {
          const user = await db.user.findUnique({ where: { id: session.userId }, select: { status: true } });
          if (!user || user.status === "INACTIVE") {
            throw new APIError("FORBIDDEN", { message: "This account is deactivated. Contact an admin." });
          }
        },
      },
    },
  },

  plugins: [nextCookies()], // must stay last
});

export type AuthSession = typeof auth.$Infer.Session;
