import { AppHeader } from "@/components/app-header";
import { requireAdmin } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { user } = await requireAdmin();
  return (
    <>
      <AppHeader title="Admin" userName={user.name} />
      <div className="mx-auto w-full max-w-5xl flex-1 p-4">{children}</div>
    </>
  );
}
