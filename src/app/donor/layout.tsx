import { Brand } from "@/components/brand";
import { LogoutButton } from "@/components/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireActiveDonor } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

/** App-like shell: no tabs; the home screen links to every other screen. */
export default async function DonorLayout({ children }: LayoutProps<"/donor">) {
  const { user } = await requireActiveDonor();
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-ink/10 bg-sidebar backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
          <Brand subtitle="Donor" />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{user.name}</span>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 pb-10 sm:p-6">{children}</main>
    </>
  );
}
