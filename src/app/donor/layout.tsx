import { Eye } from "lucide-react";

import { Brand } from "@/components/brand";
import { LogoutButton } from "@/components/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { exitViewAsAction } from "@/server/actions/view-as";
import { requireDonorView } from "@/server/auth/guards";

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

/** App-like shell: no tabs; the home screen links to every other screen. */
export default async function DonorLayout({ children }: LayoutProps<"/donor">) {
  const { user, preview } = await requireDonorView();
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-ink/10 bg-sidebar backdrop-blur-xl">
        {preview && (
          <form action={exitViewAsAction} className="bg-amber-400/20 text-sm text-amber-200">
            <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
              <p className="flex min-w-0 items-center gap-2"><Eye className="size-4 shrink-0" /> <span>Viewing as <b>{user.name}</b> · view only</span></p>
              <Button type="submit" size="sm" variant="outline">Exit</Button>
            </div>
          </form>
        )}
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
          <Brand subtitle="Donor" href="/donor" />
          <div className="flex items-center gap-3 text-sm">
            <span className="flex items-center gap-2 rounded-full py-1 pr-1 sm:bg-ink/5 sm:pr-3 sm:pl-1 sm:ring-1 sm:ring-ink/10" title={user.name}>
              <span className="grid size-7 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary ring-1 ring-primary/25">
                {initials(user.name)}
              </span>
              <span className="hidden max-w-40 truncate font-medium sm:inline">{user.name}</span>
            </span>
            <ThemeToggle />
            <div inert={preview}><LogoutButton /></div>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 pb-10 sm:p-6">{children}</main>
    </>
  );
}
