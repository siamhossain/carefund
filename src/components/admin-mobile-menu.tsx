"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { AdminNav, type NavCounts } from "@/components/admin-nav";
import { Brand } from "@/components/brand";
import { LogoutButton } from "@/components/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Phones and tablets (below `lg`): a sticky top bar with the logo and a ☰ button that slides the
 * admin menu in from the left over a dimmed page. Closes on a link tap, ✕, the backdrop, or Esc.
 */
export function AdminMobileMenu({ counts, name, email }: { counts: NavCounts; name: string; email: string }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const waiting = counts.confirmations + counts.users;
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  // Close when the page changes (also covers the browser Back button).
  // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing with navigation
  useEffect(() => setOpen(false), [path]);

  // While open: Esc closes, and the page behind does not scroll.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink/10 bg-sidebar/85 px-4 py-3 backdrop-blur-xl lg:hidden">
        <Brand subtitle="Admin" href="/admin" />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={waiting ? `Open menu (${waiting} waiting)` : "Open menu"}
            aria-expanded={open}
            aria-controls="admin-drawer"
            className="relative grid size-9 place-items-center rounded-full border border-border bg-card text-foreground transition hover:bg-muted active:scale-95"
          >
            <Menu className="size-4.5" />
            {waiting > 0 && (
              <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-rose-500 ring-2 ring-sidebar" aria-hidden />
            )}
          </button>
        </div>
      </header>

      <div className="lg:hidden" inert={!open}>
        {/* Dimmed backdrop */}
        <div
          onClick={() => setOpen(false)}
          aria-hidden
          className={`fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[2px] transition-opacity duration-300 motion-reduce:transition-none ${
            open ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        />

        {/* Drawer */}
        <aside
          id="admin-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Admin menu"
          className={`fixed inset-y-0 left-0 z-50 flex w-[82%] max-w-72 flex-col border-r border-ink/10 bg-sidebar shadow-2xl shadow-slate-950/20 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="bg-brand absolute inset-x-0 top-0 h-1" aria-hidden />
          <div className="flex items-center justify-between gap-3 p-4 pt-5">
            <Brand subtitle="Admin" href="/admin" />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="grid size-9 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95"
            >
              <X className="size-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 pb-3">
            <AdminNav counts={counts} open={open} onNavigate={() => setOpen(false)} />
          </div>

          <div className="flex items-center gap-3 border-t border-ink/10 p-4">
            <span className="bg-brand grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold text-white">{initials}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{name}</div>
              <div className="truncate text-xs text-muted-foreground">{email}</div>
            </div>
            <LogoutButton />
          </div>
        </aside>
      </div>
    </>
  );
}
