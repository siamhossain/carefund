import { redirect } from "next/navigation";

import { getSession, homeFor } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function Home() {
  const session = await getSession();
  redirect(session ? homeFor(session.user) : "/login");
}
