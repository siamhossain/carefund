import { requireActiveDonor } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function DonorDashboard() {
  const { user } = await requireActiveDonor(); // layouts don't protect pages on their own
  return <p className="text-muted-foreground">Welcome, {user.name}. Your dashboard arrives in Phase 4.</p>;
}
