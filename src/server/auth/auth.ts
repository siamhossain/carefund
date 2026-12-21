import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { db } from "@/server/db";

export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    // New accounts start PENDING_APPROVAL; don't hand them a session at sign-up.
    autoSignIn: false,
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
    },
  },

  databaseHooks: {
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
