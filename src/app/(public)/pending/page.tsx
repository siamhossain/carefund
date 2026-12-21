import { redirect } from "next/navigation";

import { homeFor, requireUser } from "@/server/auth/guards";

import { StatusCard } from "../status-card";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function PendingPage() {
  const { user } = await requireUser();
  if (user.status !== "PENDING_APPROVAL") redirect(homeFor(user));

  return (
    <StatusCard title="Waiting for approval">
      Thanks for registering, {user.name}. An admin will review your account soon.
    </StatusCard>
  );
}
