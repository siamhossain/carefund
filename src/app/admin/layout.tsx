import { AppHeader } from "@/components/app-header";
import { requireAdmin } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { user } = await requireAdmin();
  return (
    <>
      <AppHeader
        title="Admin"
        userName={user.name}
        links={[
          { href: "/admin", label: "Dashboard" },
          { href: "/admin/months", label: "Month" },
          { href: "/admin/confirmations", label: "Confirmations" },
          { href: "/admin/receipts", label: "Receipts" },
          { href: "/admin/expenses", label: "Expenses" },
          { href: "/admin/accounts", label: "Accounts" },
          { href: "/admin/reports", label: "Reports" },
          { href: "/admin/users", label: "Users" },
        ]}
      />
      <div className="mx-auto w-full max-w-5xl flex-1 p-4">{children}</div>
    </>
  );
}
