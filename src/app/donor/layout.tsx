import { Brand } from "@/components/brand";
import { DonorBottomBar, DonorNav } from "@/components/donor-nav";
import { LogoutButton } from "@/components/logout-button";
import { requireActiveDonor } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function DonorLayout({ children }: LayoutProps<"/donor">) {
  const { user } = await requireActiveDonor();
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-white/10 bg-sidebar backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <Brand subtitle="Donor" />
          <DonorNav />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{user.name}</span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-24 sm:p-6">{children}</main>
      <DonorBottomBar />
    </>
  );
}
