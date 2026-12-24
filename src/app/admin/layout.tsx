import { AdminMobileMenu } from "@/components/admin-mobile-menu";
import { AdminNav } from "@/components/admin-nav";
import { Brand } from "@/components/brand";
import { LogoutButton } from "@/components/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { user } = await requireAdmin();
  const [confirmations, users] = await Promise.all([
    db.donationConfirmation.count({ where: { status: "PENDING" } }),
    db.user.count({ where: { status: "PENDING_APPROVAL" } }),
  ]);
  const initials = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <AdminMobileMenu counts={{ confirmations, users }} name={user.name} email={user.email} />
      {/* Desktop sidebar */}
      <aside className="z-10 hidden border-r border-ink/10 bg-sidebar backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col">
        <div className="flex items-center justify-between gap-3 p-5">
          <Brand subtitle="Admin" href="/admin" />
          <ThemeToggle />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-3">
          <AdminNav counts={{ confirmations, users }} />
        </div>
        <div className="flex items-center gap-3 border-t border-ink/10 p-4">
          <span className="grid size-9 place-items-center rounded-full bg-ink/10 text-sm font-semibold">{initials}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user.name}</div>
            <div className="truncate text-xs text-muted-foreground">{user.email}</div>
          </div>
          <LogoutButton />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
