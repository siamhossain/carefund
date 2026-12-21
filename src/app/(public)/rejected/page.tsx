import { redirect } from "next/navigation";

import { homeFor, requireUser } from "@/server/auth/guards";

import { StatusCard } from "../status-card";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function RejectedPage() {
  const { user } = await requireUser();
  if (user.status !== "REJECTED") redirect(homeFor(user));

  return (
    <StatusCard title="Registration not approved">
      Your registration was not approved. If you think this is a mistake, contact the group admin.
    </StatusCard>
  );
}
