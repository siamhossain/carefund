import { LogoutButton } from "@/components/logout-button";

import { AuthShell } from "./auth-shell";

export function StatusCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <AuthShell title={title} description={children}>
      <LogoutButton className="justify-self-start" />
    </AuthShell>
  );
}
