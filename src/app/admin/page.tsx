import { requireAdmin } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function AdminDashboard() {
  await requireAdmin(); // layouts don't protect pages on their own
  return <p className="text-muted-foreground">Admin dashboard: coming in Phase 7.</p>;
}
