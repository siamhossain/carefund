import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { db } from "@/server/db";

import { auth, type AuthSession } from "./auth";

type SessionUser = AuthSession["user"];

/**
 * Guards for pages, layouts and Server Actions. Call one at the top of EVERY page and
 * action: a layout guard alone does not protect child pages or actions.
 * Each guard either returns the session or redirects (redirect() throws).
 */

/** Current session or null; cached for the rest of the request. */
export const getSession = cache(async (): Promise<AuthSession | null> => {
  return auth.api.getSession({ headers: await headers() });
});

/** Where a signed-in user belongs. */
export function homeFor(user: Pick<SessionUser, "role" | "status">): string {
  switch (user.status) {
    case "PENDING_APPROVAL":
      return "/pending";
    case "REJECTED":
      return "/rejected";
    case "ACTIVE":
      return user.role === "ADMIN" ? "/admin" : "/donor";
    default:
      return "/login";
  }
}

/** Any signed-in, non-deactivated user. */
export async function requireUser(): Promise<AuthSession> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.status === "INACTIVE") {
    // Deactivated while signed in: kill every session so the cookie stops working.
    await db.session.deleteMany({ where: { userId: session.user.id } });
    redirect("/login?deactivated=1");
  }
  return session;
}

export async function requireAdmin(): Promise<AuthSession> {
  const session = await requireUser();
  if (session.user.role !== "ADMIN" || session.user.status !== "ACTIVE") redirect(homeFor(session.user));
  return session;
}

/** Any ACTIVE user, admin or donor: for things both have, like phone notifications. */
export async function requireActiveUser(): Promise<AuthSession> {
  const session = await requireUser();
  if (session.user.status !== "ACTIVE") redirect(homeFor(session.user));
  return session;
}

/** Which donor an admin is viewing as. Worthless without an active admin session. */
export const VIEW_AS_COOKIE = "carefund_view_as";

/**
 * For donor PAGES: the signed-in donor, or the donor an admin chose with "View as donor"
 * (`preview: true`). Server Actions must keep using requireActiveDonor, so a preview can look
 * but never confirm, cancel or subscribe for the donor.
 */
export const requireDonorView = cache(async (): Promise<{ user: { id: string; name: string }; preview: boolean }> => {
  const session = await requireUser();
  if (session.user.role === "ADMIN" && session.user.status === "ACTIVE") {
    const id = (await cookies()).get(VIEW_AS_COOKIE)?.value;
    const user = id && (await db.user.findFirst({ where: { id, role: "DONOR", status: "ACTIVE" }, select: { id: true, name: true } }));
    if (user) return { user, preview: true };
  }
  return { user: (await requireActiveDonor()).user, preview: false };
});

export async function requireActiveDonor(): Promise<AuthSession> {
  const session = await requireUser();
  if (session.user.role !== "DONOR" || session.user.status !== "ACTIVE") redirect(homeFor(session.user));
  return session;
}
