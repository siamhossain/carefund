import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { amountSchema, nameSchema, phoneSchema } from "@/lib/validation/users";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email";
import { verificationEmail } from "@/server/emails/verification";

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

  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    // New accounts start PENDING_APPROVAL; don't hand them a session at sign-up.
    autoSignIn: false,
    // No sign-in until the email link is clicked; then the admin approval step follows as before.
    requireEmailVerification: true,
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true, // a sign-in attempt with an unconfirmed email sends a fresh link
    autoSignInAfterVerification: false,
    expiresIn: 60 * 60 * 24, // 24 hours
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({ to: user.email, toName: user.name, ...verificationEmail(user.name, url) });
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
    },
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
          return {
            data: {
              ...user,
              name: name.data,
              phone: phone.data,
              proposedAmount: amount.data,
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
